import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import * as sharpModule from 'sharp';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import { mediaUrl } from './media-paths';
import { LocalStorageAdapter, S3StorageAdapter } from './media-storage';

const sharp = sharpModule as unknown as typeof sharpModule.default;

export const MAX_IMAGE_BYTES = 1_500_000;
const MAX_PIXELS = 16_000_000;
const CLEANUP_PERIOD_MS = 60 * 60_000;
const ORPHAN_GRACE_MS = 7 * 24 * CLEANUP_PERIOD_MS;
const key = (id: string) => `${id}.webp`;

const hasReferences = Prisma.sql`
  EXISTS (SELECT 1 FROM banners WHERE image_url = '/api/v1/media/' || asset.id || '.webp')
  OR EXISTS (SELECT 1 FROM users WHERE avatar_url = '/api/v1/media/' || asset.id || '.webp')
  OR EXISTS (
    SELECT 1 FROM shop_items item
    CROSS JOIN LATERAL jsonb_each_text(item.config_json) field
    WHERE field.value = '/api/v1/media/' || asset.id || '.webp'
  )`;

function inputFormat(bytes: Buffer) {
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return 'png';
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'jpeg';
  if (/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'gif';
  if (
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'webp';
}

export async function prepareImage(bytes: Buffer) {
  const format = inputFormat(bytes);
  if (!format || bytes.length > MAX_IMAGE_BYTES)
    throw new BadRequestException({
      code: 'INVALID_IMAGE',
      message: 'Use a PNG, JPEG, GIF, or WebP file under 1.5 MB',
    });
  try {
    const image = sharp(bytes, {
      animated: true,
      limitInputPixels: MAX_PIXELS,
    });
    const metadata = await image.metadata();
    if (
      metadata.format !== format ||
      (metadata.pages ?? 1) > 120 ||
      metadata.width * metadata.height > MAX_PIXELS
    )
      throw new Error('Unsupported image dimensions or format');
    const transformed = await image
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
    if (transformed.length > MAX_IMAGE_BYTES)
      throw new Error('Image output exceeds limit');
    return transformed;
  } catch {
    throw new BadRequestException({
      code: 'INVALID_IMAGE',
      message: 'Image is invalid or exceeds processing limits',
    });
  }
}

@Injectable()
export class MediaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaService.name);
  private readonly local = new LocalStorageAdapter();
  private readonly s3 =
    process.env.S3_ENDPOINT || process.env.MEDIA_STORAGE === 's3'
      ? new S3StorageAdapter()
      : undefined;
  private cleanupTimer?: NodeJS.Timeout;

  constructor(private readonly db: PrismaService) {}

  onModuleInit() {
    this.cleanupTimer = setInterval(() => {
      void this.prune().catch(() =>
        this.logger.warn('Media cleanup will be retried'),
      );
    }, CLEANUP_PERIOD_MS);
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }

  private storage(name: string) {
    if (name === 'local') return this.local;
    if (name === 's3' && this.s3) return this.s3;
    throw new Error('Media storage backend is unavailable');
  }

  async upload(bytes?: Buffer) {
    if (!bytes)
      throw new BadRequestException({
        code: 'INVALID_IMAGE',
        message: 'Image file is required',
      });
    const image = await prepareImage(bytes);
    const id = randomUUID();
    const storage =
      this.s3 && process.env.MEDIA_STORAGE !== 'local' ? 's3' : 'local';
    await this.db.mediaAsset.create({
      data: { id, storage, bytes: image.length },
    });
    try {
      await this.storage(storage).put(key(id), image);
    } catch (error) {
      await this.db.mediaAsset.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      throw error;
    }
    return { url: mediaUrl(id) };
  }

  async get(id: string) {
    const asset = await this.db.mediaAsset.findUnique({
      where: { id, deletedAt: null },
    });
    if (!asset) throw new NotFoundException('Image not found');
    return this.storage(asset.storage).get(key(id));
  }

  private async prune() {
    const cutoff = new Date(Date.now() - ORPHAN_GRACE_MS);
    const candidates = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM media_assets asset
      WHERE deleted_at IS NOT NULL OR (created_at < ${cutoff} AND NOT (${hasReferences}))
      ORDER BY created_at LIMIT 50`;
    for (const { id } of candidates) {
      const storage = await this.db.$transaction(async (tx) => {
        const [asset] = await tx.$queryRaw<
          { storage: string; deleted_at: Date | null }[]
        >`
          SELECT storage, deleted_at FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
        if (!asset) return;
        if (!asset.deleted_at) {
          const [{ linked }] = await tx.$queryRaw<{ linked: boolean }[]>`
            SELECT (${hasReferences}) AS linked FROM media_assets asset WHERE id = ${id}::uuid`;
          if (linked) return;
          await tx.mediaAsset.update({
            where: { id },
            data: { deletedAt: new Date() },
          });
        }
        return asset.storage;
      });
      if (!storage) continue;
      try {
        await this.storage(storage).delete(key(id));
        await this.db.mediaAsset.deleteMany({ where: { id } });
      } catch {
        this.logger.warn(`Could not delete media asset ${id}`);
      }
    }
  }
}
