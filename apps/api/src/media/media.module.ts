import {
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';
import { mediaId } from './media-paths';
import { MediaService } from './media.service';

type ImageResponse = {
  redirect(status: number, location: string): void;
  setHeader(name: string, value: string): void;
  send(bytes: Buffer): void;
};

@Controller('media')
class MediaController {
  constructor(private readonly media: MediaService) {}

  @Get(':filename')
  async get(
    @Param('filename') filename: string,
    @Res() response: ImageResponse,
  ) {
    const id = mediaId(`/api/v1/media/${filename}`);
    if (!id) throw new NotFoundException('Image not found');
    const image = await this.media.get(id);
    response.setHeader('Cache-Control', 'public, max-age=3600');
    if ('url' in image) {
      response.redirect(302, image.url);
      return;
    }
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.send(image.bytes);
  }
}

@Module({
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
