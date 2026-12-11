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
import { AdminContentService } from './admin-content.service';
import { AdminOperationsService } from './admin-operations.service';

type RequestContext = AuthenticatedRequest & { requestId: string };
const actor = (r: RequestContext) => ({
  userId: r.principal!.userId,
  requestId: r.requestId,
});
const wrap = (data: unknown, r: RequestContext) => ({
  data,
  meta: { requestId: r.requestId },
});

@Controller('admin')
@UseGuards(AccessGuard, AdminGuard)
export class AdminController {
  constructor(
    @Inject(AdminContentService) private readonly content: AdminContentService,
    @Inject(AdminOperationsService)
    private readonly ops: AdminOperationsService,
  ) {}

  @Get('overview') async overview(@Req() r: RequestContext) {
    return wrap(await this.ops.overview(), r);
  }

  @Get('courses') async courses(
    @Query() q: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    return wrap({ items: await this.content.courses(q) }, r);
  }
  @Post('courses') async createCourse(
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.createCourse(b, actor(r)), r);
  }
  @Patch('courses/:id') async patchCourse(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.patchCourse(id, b, actor(r)), r);
  }
  @Get('sections') async sections(
    @Query() q: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    return wrap({ items: await this.content.sections(q) }, r);
  }
  @Post('sections') async createSection(
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.createSection(b, actor(r)), r);
  }
  @Patch('sections/:id') async patchSection(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.patchSection(id, b, actor(r)), r);
  }
  @Get('lessons') async lessons(
    @Query() q: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    return wrap({ items: await this.content.lessons(q) }, r);
  }
  @Post('lessons') async createLesson(
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.createLesson(b, actor(r)), r);
  }
  @Patch('lessons/:id') async patchLesson(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.patchLesson(id, b, actor(r)), r);
  }
  @Post('lessons/:id/publish') async publishLesson(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.publishLesson(id, b, actor(r)), r);
  }
  @Get('speed-configs') async speedConfigs(
    @Query() q: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    return wrap({ items: await this.content.speedConfigs(q) }, r);
  }
  @Post('speed-configs') async createSpeed(
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.createSpeed(b, actor(r)), r);
  }
  @Patch('speed-configs/:id') async patchSpeed(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.patchSpeed(id, b, actor(r)), r);
  }
  @Post('speed-configs/:id/publish') async publishSpeed(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.content.publishSpeed(id, b, actor(r)), r);
  }
  @Get('users') async users(
    @Query() q: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    const { items, hasMore, nextCursor } = await this.ops.users(q);
    return {
      data: { items },
      meta: { requestId: r.requestId, hasMore, nextCursor },
    };
  }
  @Patch('users/:id/status') async userStatus(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.ops.userStatus(id, b, actor(r)), r);
  }
  @Get('audit-logs') async auditLogs(
    @Query() q: Record<string, string>,
    @Req() r: RequestContext,
  ) {
    const { items, hasMore, nextCursor } = await this.ops.auditLogs(q);
    return {
      data: { items },
      meta: { requestId: r.requestId, hasMore, nextCursor },
    };
  }
  @Get('themes') async themes(@Req() r: RequestContext) {
    return wrap({ items: await this.ops.themes() }, r);
  }
  @Post('themes') async createTheme(
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.ops.createTheme(b, actor(r)), r);
  }
  @Patch('themes/:id') async patchTheme(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.ops.patchTheme(id, b, actor(r)), r);
  }
  @Get('banners') async banners(@Req() r: RequestContext) {
    return wrap({ items: await this.ops.banners() }, r);
  }
  @Post('banners') async createBanner(
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.ops.createBanner(b, actor(r)), r);
  }
  @Patch('banners/:id') async patchBanner(
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.ops.patchBanner(id, b, actor(r)), r);
  }
  @Get('site-settings') async siteSettings(@Req() r: RequestContext) {
    return wrap(await this.ops.siteSettings(), r);
  }
  @Patch('site-settings') async patchSiteSettings(
    @Body() b: unknown,
    @Req() r: RequestContext,
  ) {
    return wrap(await this.ops.patchSiteSettings(b, actor(r)), r);
  }
}
