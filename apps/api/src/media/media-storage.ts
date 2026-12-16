import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type MediaLocation = { bytes: Buffer } | { url: string };

export interface MediaStorage {
  put(key: string, data: Buffer): Promise<unknown>;
  get(key: string): Promise<MediaLocation>;
  delete(key: string): Promise<unknown>;
}

export class LocalStorageAdapter implements MediaStorage {
  private readonly directory = join(process.cwd(), 'media-files');

  async put(key: string, data: Buffer) {
    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, key), data, { flag: 'wx' });
  }

  async get(key: string) {
    return { bytes: await readFile(join(this.directory, key)) };
  }

  async delete(key: string) {
    try {
      await unlink(join(this.directory, key));
    } catch (cause) {
      if (
        !(cause instanceof Error) ||
        !('code' in cause) ||
        cause.code !== 'ENOENT'
      )
        throw cause;
    }
  }
}

export class S3StorageAdapter implements MediaStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string;

  constructor() {
    const {
      S3_ENDPOINT,
      S3_BUCKET,
      S3_PUBLIC_BASE_URL,
      S3_ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY,
    } = process.env;
    if (
      !S3_ENDPOINT ||
      !S3_BUCKET ||
      !S3_PUBLIC_BASE_URL ||
      !S3_ACCESS_KEY_ID ||
      !S3_SECRET_ACCESS_KEY
    )
      throw new Error(
        'Cloud media storage requires endpoint, bucket, public URL and credentials',
      );
    const endpoint = new URL(S3_ENDPOINT);
    const publicBase = new URL(S3_PUBLIC_BASE_URL);
    if (
      endpoint.protocol !== 'https:' ||
      publicBase.protocol !== 'https:' ||
      publicBase.search ||
      publicBase.hash ||
      publicBase.username ||
      publicBase.password
    )
      throw new Error('Invalid HTTPS media storage URLs');
    this.bucket = S3_BUCKET;
    this.publicBase = publicBase.href.replace(/\/$/, '');
    this.client = new S3Client({
      endpoint: endpoint.href,
      region: process.env.S3_REGION || 'auto',
      forcePathStyle: true,
      credentials: {
        accessKeyId: S3_ACCESS_KEY_ID,
        secretAccessKey: S3_SECRET_ACCESS_KEY,
      },
    });
  }

  put(key: string, data: Buffer) {
    return this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        ContentType: 'image/webp',
        CacheControl: 'public, max-age=86400',
      }),
      { abortSignal: AbortSignal.timeout(15_000) },
    );
  }

  async get(key: string) {
    return { url: `${this.publicBase}/${key}` };
  }

  delete(key: string) {
    return this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      {
        abortSignal: AbortSignal.timeout(15_000),
      },
    );
  }
}
