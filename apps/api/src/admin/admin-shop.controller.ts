import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AccessGuard,
  AdminGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { CatHouseService } from '../cat-house/cat-house.service';

type RequestContext = AuthenticatedRequest & { requestId: string };

const actor = (r: RequestContext) => ({
  userId: r.principal!.userId,
  requestId: r.requestId,
});
const wrap = (data: unknown, r: RequestContext) => ({
  data,
  meta: { requestId: r.requestId },
});

const ALLOWED_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
};

const MAX_UPLOAD_BYTES = 1_500_000;
export const SHOP_UPLOADS_DIR = join(process.cwd(), 'uploads', 'shop');

@Controller('admin/shop-items')
@UseGuards(AccessGuard, AdminGuard)
export class AdminShopController {
  constructor(
    @Inject(CatHouseService) private readonly house: CatHouseService,
  ) {}

  @Get()
  async list(
    @Query() query: Record<string, string>,
    @Req() request: RequestContext,
  ) {
    return wrap({ items: await this.house.listAdminItems(query) }, request);
  }

  @Post()
  async create(@Body() body: unknown, @Req() request: RequestContext) {
    return wrap(await this.house.createAdminItem(body, actor(request)), request);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return wrap(
      await this.house.updateAdminItem(id, body, actor(request)),
      request,
    );
  }

  @Post('upload')
  async upload(@Body() body: unknown, @Req() request: RequestContext) {
    const input =
      body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const dataUrl = typeof input.dataUrl === 'string' ? input.dataUrl : '';
    const match = dataUrl.match(/^data:(image\/(?:png|webp|jpeg|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      throw new BadRequestException({
        code: 'INVALID_IMAGE',
        message: 'Only PNG, WebP, JPG, or GIF images are supported',
      });
    }
    const ext = ALLOWED_MIME[match[1]];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException({
        code: 'IMAGE_TOO_LARGE',
        message: 'Image must be under 1.5MB',
      });
    }
    await mkdir(SHOP_UPLOADS_DIR, { recursive: true });
    const filename = `${randomUUID()}.${ext}`;
    await writeFile(join(SHOP_UPLOADS_DIR, filename), buffer);
    return wrap({ url: `/api/v1/uploads/shop/${filename}` }, request);
  }
}
