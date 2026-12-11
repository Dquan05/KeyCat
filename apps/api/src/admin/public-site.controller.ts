import { Controller, Get, Inject, Req } from '@nestjs/common';
import { AdminOperationsService } from './admin-operations.service';

type PublicRequestContext = { requestId: string };

@Controller('public')
export class PublicSiteController {
  constructor(
    @Inject(AdminOperationsService)
    private readonly ops: AdminOperationsService,
  ) {}

  @Get('site-config')
  async siteConfig(@Req() r: PublicRequestContext) {
    return {
      data: await this.ops.publicSiteConfig(),
      meta: { requestId: r.requestId },
    };
  }
}
