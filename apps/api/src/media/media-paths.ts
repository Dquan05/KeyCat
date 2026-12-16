import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

const mediaPath =
  /^\/api\/v1\/media\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.webp$/;
const staticImage =
  /^\/(?:assets|brand|(?:api\/)?v1\/uploads)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp|gif|svg|avif)$/;

export const mediaUrl = (id: string) => `/api/v1/media/${id}.webp`;
export const mediaId = (path: string) => mediaPath.exec(path)?.[1];
export const isProjectImage = (path: string) =>
  !!mediaId(path) || staticImage.test(path);

export async function requireMediaAssets(
  tx: Prisma.TransactionClient,
  values: unknown[],
) {
  const ids = Array.from(
    new Set(
      values.flatMap((value) => {
        const id = typeof value === 'string' ? mediaId(value) : undefined;
        return id ? [id] : [];
      }),
    ),
  ).sort();
  for (const id of ids) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM media_assets WHERE id = ${id}::uuid AND deleted_at IS NULL FOR SHARE`;
    if (!rows.length)
      throw new BadRequestException({
        code: 'INVALID_IMAGE',
        message: 'Uploaded image is unavailable',
      });
  }
}
