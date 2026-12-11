import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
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
import { AdminTemplateReviewService } from './admin-template-review.service';

type RequestContext = AuthenticatedRequest & { requestId: string };
const actor = (request: RequestContext) => ({
  userId: request.principal!.userId,
  requestId: request.requestId,
});
const wrap = (data: unknown, request: RequestContext) => ({
  data,
  meta: { requestId: request.requestId },
});

@Controller('admin/templates')
@UseGuards(AccessGuard, AdminGuard)
export class AdminTemplateReviewController {
  constructor(
    @Inject(AdminTemplateReviewService)
    private readonly reviews: AdminTemplateReviewService,
  ) {}

  @Get('review-queue')
  list(@Query() query: Record<string, string>, @Req() request: RequestContext) {
    return this.reviews.list(query, request.requestId);
  }

  @Get(':id/reviews/:reviewId')
  async detail(
    @Param('id') id: string,
    @Param('reviewId') reviewId: string,
    @Req() request: RequestContext,
  ) {
    return wrap(await this.reviews.detail(id, reviewId), request);
  }

  @Post(':id/decision')
  async decide(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return wrap(await this.reviews.decide(id, body, actor(request)), request);
  }

  @Post(':id/hide')
  async hide(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return wrap(await this.reviews.hide(id, body, actor(request)), request);
  }
}
