import {
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Req,
  Sse,
  UseGuards,
} from '@nestjs/common';
import {
  AccessGuard,
  AdminGuard,
  StartGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { AuthModule } from '../auth/auth.module';
import { DuelsService } from './duels.service';
import { DuelBanks } from './duel-banks';

type RequestContext = AuthenticatedRequest & { requestId: string };
const envelope = (data: unknown, request: RequestContext) => ({
  data,
  meta: { requestId: request.requestId },
});

@Controller('duels')
@UseGuards(AccessGuard, StartGuard)
class DuelsController {
  constructor(@Inject(DuelsService) private readonly duels: DuelsService) {}

  @Get()
  async state(@Req() request: RequestContext) {
    return envelope(await this.duels.state(request.principal!.userId), request);
  }

  @Sse('updates')
  updates(@Req() request: RequestContext) {
    return this.duels.watch(request.principal!.userId);
  }

  @Get(':id')
  async match(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.duels.state(request.principal!.userId, id),
      request,
    );
  }

  @Post('actions')
  async action(@Body() value: unknown, @Req() request: RequestContext) {
    return envelope(
      await this.duels.action(request.principal!.userId, value),
      request,
    );
  }

  @Post(':id/progress')
  async progress(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() value: unknown,
    @Req() request: RequestContext,
  ) {
    await this.duels.progress(request.principal!.userId, id, value);
    return envelope(null, request);
  }

  @Post(':id/finish')
  async finish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() value: unknown,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.duels.finish(request.principal!.userId, id, value),
      request,
    );
  }
}

@Controller('admin/duel-banks')
@UseGuards(AccessGuard, AdminGuard)
class DuelBanksController {
  constructor(@Inject(DuelBanks) private readonly banks: DuelBanks) {}

  @Get()
  async list(@Req() request: RequestContext) {
    return envelope(await this.banks.list(), request);
  }

  @Patch()
  async save(@Body() body: unknown, @Req() request: RequestContext) {
    return envelope(await this.banks.save(body), request);
  }

  @Post('import')
  async import(@Body() body: unknown, @Req() request: RequestContext) {
    return envelope(await this.banks.import(body), request);
  }

  @Post('preview')
  async preview(@Body() body: unknown, @Req() request: RequestContext) {
    return envelope(await this.banks.preview(body), request);
  }
}

@Module({
  imports: [AuthModule],
  providers: [DuelsService, DuelBanks],
  controllers: [DuelsController, DuelBanksController],
})
export class DuelsModule {}
