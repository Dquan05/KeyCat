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
import { AuthService } from '../auth/auth.service';
import { ExploreService } from './explore.service';

type RequestContext = AuthenticatedRequest & { requestId: string };

@Controller()
export class ExploreController {
  constructor(
    @Inject(ExploreService) private readonly explore: ExploreService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @Get('explore/templates')
  list(@Query() query: Record<string, string>, @Req() request: RequestContext) {
    return this.explore.list(query, request.requestId);
  }

  @Get('explore/templates/:id')
  async detail(@Param('id') id: string, @Req() request: RequestContext) {
    const authenticated = request.headers.authorization
      ? !!(await this.auth.authenticate(request.headers.authorization))
      : false;
    return {
      data: await this.explore.detail(id, authenticated),
      meta: { requestId: request.requestId },
    };
  }

  @Post('templates/:id/report')
  @UseGuards(AccessGuard)
  async report(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return {
      data: await this.explore.report(id, request.principal!.userId, body),
      meta: { requestId: request.requestId },
    };
  }

  @Get('admin/templates/reports')
  @UseGuards(AccessGuard, AdminGuard)
  reports(
    @Query() query: Record<string, string>,
    @Req() request: RequestContext,
  ) {
    return this.explore.listReports(query, request.requestId);
  }

  @Patch('admin/templates/reports/:id')
  @UseGuards(AccessGuard, AdminGuard)
  async updateReport(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return {
      data: await this.explore.updateReport(
        id,
        body,
        request.principal!.userId,
        request.requestId,
      ),
      meta: { requestId: request.requestId },
    };
  }
}
