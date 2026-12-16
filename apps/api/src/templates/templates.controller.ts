import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessGuard, StartGuard, type AuthenticatedRequest } from '../auth/auth.guard';
import { TemplatesService } from './templates.service';

type RequestContext = AuthenticatedRequest & { requestId: string };
const envelope = (data: unknown, request: RequestContext) => ({
  data,
  meta: { requestId: request.requestId },
});

@Controller('templates')
@UseGuards(AccessGuard)
export class TemplatesController {
  constructor(
    @Inject(TemplatesService) private readonly templates: TemplatesService,
  ) {}

  @Get()
  list(@Query() query: Record<string, string>, @Req() request: RequestContext) {
    return this.templates.list(
      request.principal!.userId,
      query,
      request.requestId,
    );
  }

  @Post()
  async create(@Body() body: unknown, @Req() request: RequestContext) {
    return envelope(
      await this.templates.create(request.principal!.userId, body),
      request,
    );
  }

  @Get(':id')
  async detail(@Param('id') id: string, @Req() request: RequestContext) {
    return envelope(
      await this.templates.detail(id, request.principal!.userId),
      request,
    );
  }

  @Post('weak-key-drill')
  @UseGuards(StartGuard)
  async drill(@Body('locale') locale: unknown, @Req() request: RequestContext) {
    return envelope(await this.templates.createWeakKeyDrill(request.principal!.userId, locale), request);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.templates.update(id, request.principal!.userId, body),
      request,
    );
  }

  @Post(':id/clone')
  async clone(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.templates.clone(id, request.principal!.userId, body),
      request,
    );
  }

  @Post(':id/submit-review')
  async submit(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.templates.submit(id, request.principal!.userId, body),
      request,
    );
  }

  @Delete(':id')
  @HttpCode(204)
  archive(@Param('id') id: string, @Req() request: RequestContext) {
    return this.templates.archive(id, request.principal!.userId);
  }
}
