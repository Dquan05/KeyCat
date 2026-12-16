import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AccessGuard,
  AdminGuard,
  StartGuard,
  type AuthenticatedRequest,
} from '../auth/auth.guard';
import { PracticeService } from './practice.service';
import { AssessmentAnalysisService } from './assessment-analysis.service';
import { CoachKnowledgeService } from './coach-knowledge.service';

type RequestContext = AuthenticatedRequest & { requestId: string };
const envelope = (data: unknown, request: RequestContext) => ({
  data,
  meta: { requestId: request.requestId },
});

@Controller('practice/attempts')
@UseGuards(AccessGuard)
export class PracticeController {
  constructor(
    @Inject(PracticeService) private readonly practice: PracticeService,
  ) {}

  @Post()
  @UseGuards(StartGuard)
  async start(@Body() body: unknown, @Req() request: RequestContext) {
    return envelope(
      await this.practice.start(body, request.principal!.userId),
      request,
    );
  }

  @Post(':attemptId/finish')
  @HttpCode(200)
  async finish(
    @Param('attemptId') attemptId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.practice.finish(attemptId, key, body, request.principal!),
      request,
    );
  }

  @Post(':attemptId/abandon')
  @HttpCode(200)
  async abandon(
    @Param('attemptId') attemptId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.practice.abandon(attemptId, key, body, request.principal!),
      request,
    );
  }

  @Get(':attemptId')
  async attempt(
    @Param('attemptId') attemptId: string,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.practice.attempt(attemptId, request.principal!),
      request,
    );
  }
}

@Controller('typing-assessment')
@UseGuards(AccessGuard)
export class TypingAssessmentController {
  constructor(
    @Inject(PracticeService) private readonly practice: PracticeService,
    @Inject(AssessmentAnalysisService)
    private readonly analysis: AssessmentAnalysisService,
  ) {}

  @Get()
  async assessment(@Req() request: RequestContext) {
    const principal = request.principal!;
    return envelope(
      {
        ...(await this.practice.assessment(principal.userId)),
        analysisAvailable:
          principal.role === 'MEMBER' &&
          principal.emailVerified &&
          this.analysis.enabled('member'),
      },
      request,
    );
  }

  @Post('analysis')
  @HttpCode(200)
  @UseGuards(StartGuard)
  async analyze(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
    @Req() request: RequestContext,
  ) {
    const principal = request.principal!;
    if (principal.role !== 'MEMBER')
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Member analysis is for Member accounts',
      });
    return envelope(
      await this.analysis.analyze(
        'member',
        {
          userId: principal.userId,
          requestId: request.requestId,
        },
        body,
        key,
      ),
      request,
    );
  }
}

@Controller('admin/assessment-ai')
@UseGuards(AccessGuard, AdminGuard)
export class AssessmentAnalysisAdminController {
  constructor(
    @Inject(AssessmentAnalysisService)
    private readonly analysis: AssessmentAnalysisService,
    @Inject(CoachKnowledgeService) private readonly knowledge: CoachKnowledgeService,
  ) {}

  @Get()
  async operations(@Req() request: RequestContext) {
    return envelope(await this.analysis.operations(), request);
  }

  @Get('knowledge')
  async documents(@Req() request: RequestContext) {
    return envelope({ items: await this.knowledge.list() }, request);
  }

  @Post('knowledge')
  async createDocument(@Body() body: unknown, @Req() request: RequestContext) {
    return envelope(await this.knowledge.save(body, { userId: request.principal!.userId, requestId: request.requestId }), request);
  }

  @Patch('knowledge/:id')
  async updateDocument(@Param('id') id: string, @Body() body: unknown, @Req() request: RequestContext) {
    return envelope(await this.knowledge.save(body, { userId: request.principal!.userId, requestId: request.requestId }, id), request);
  }

  @Post('knowledge/:id/reindex')
  async reindex(@Param('id') id: string, @Req() request: RequestContext) {
    return envelope(await this.knowledge.reindex(id), request);
  }

  @Post('fixture')
  @HttpCode(200)
  async fixture(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
    @Req() request: RequestContext,
  ) {
    return envelope(
      await this.analysis.analyze(
        'admin',
        {
          userId: request.principal!.userId,
          requestId: request.requestId,
        },
        body,
        key,
      ),
      request,
    );
  }
}
