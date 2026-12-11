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
  UseGuards,
} from '@nestjs/common';
import {
  AccessGuard,
  AdminGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { uuid } from './admin.validation';
import { ModerationService } from './moderation.service';

type RequestContext = AuthenticatedRequest & { requestId: string };
const actor = (r: RequestContext) => ({
  userId: r.principal!.userId,
  requestId: r.requestId,
});
const wrap = (data: unknown, r: RequestContext) => ({
  data,
  meta: { requestId: r.requestId },
});

@Controller()
@UseGuards(AccessGuard)
export class ModerationController {
  constructor(
    @Inject(ModerationService) private readonly moderation: ModerationService,
  ) {}

  @Get('me/hide-request')
  async accountRequest(@Req() r: RequestContext) {
    return wrap(await this.moderation.latest(actor(r).userId, null), r);
  }

  @Post('me/hide-request')
  async submitAccount(@Body() body: unknown, @Req() r: RequestContext) {
    return wrap(await this.moderation.submit(actor(r).userId, null, body), r);
  }

  @Get('templates/:id/hide-request')
  async templateRequest(@Param('id') id: string, @Req() r: RequestContext) {
    return wrap(await this.moderation.latest(actor(r).userId, uuid(id)), r);
  }

  @Post('templates/:id/hide-request')
  async submitTemplate(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(
      await this.moderation.submit(actor(r).userId, uuid(id), body),
      r,
    );
  }

  @Patch('me/hide-requests/:id/withdraw')
  async withdraw(@Param('id') id: string, @Req() r: RequestContext) {
    return wrap(await this.moderation.withdraw(actor(r).userId, uuid(id)), r);
  }

  @Get('admin/hide-requests')
  @UseGuards(AdminGuard)
  async queue(
    @Query() query: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    const { items, hasMore, nextCursor } = await this.moderation.queue(query);
    return {
      data: { items },
      meta: { requestId: r.requestId, hasMore, nextCursor },
    };
  }

  @Patch('admin/hide-requests/:id')
  @UseGuards(AdminGuard)
  async decide(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.moderation.decide(uuid(id), body, actor(r)), r);
  }

  @Patch('admin/users/:id/visibility')
  @UseGuards(AdminGuard)
  async changeAccount(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.moderation.account(uuid(id), body, actor(r)), r);
  }

  @Get('admin/users/:id/hidden-activity')
  @UseGuards(AdminGuard)
  async hiddenActivity(
    @Param('id') id: string,
    @Query() query: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    const { items, assessment, audit, nextCursor } =
      await this.moderation.hiddenActivity(uuid(id), query);
    return {
      data: { items, assessment, audit },
      meta: { requestId: r.requestId, hasMore: !!nextCursor, nextCursor },
    };
  }
}
