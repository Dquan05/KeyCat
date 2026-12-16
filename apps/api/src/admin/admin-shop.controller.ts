import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  AccessGuard,
  AdminGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { CatHouseService } from '../cat-house/cat-house.service';
import { MAX_IMAGE_BYTES, MediaService } from '../media/media.service';

type RequestContext = AuthenticatedRequest & { requestId: string };

const actor = (r: RequestContext) => ({
  userId: r.principal!.userId,
  requestId: r.requestId,
});
const wrap = (data: unknown, r: RequestContext) => ({
  data,
  meta: { requestId: r.requestId },
});

@Controller('admin/shop-items')
@UseGuards(AccessGuard, AdminGuard)
export class AdminShopController {
  constructor(
    @Inject(CatHouseService) private readonly house: CatHouseService,
    @Inject(MediaService) private readonly media: MediaService,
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
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
  }))
  async upload(@UploadedFile() file: { buffer: Buffer } | undefined, @Req() request: RequestContext) {
    return wrap(await this.media.upload(file?.buffer), request);
  }
}
