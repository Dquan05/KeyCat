import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  PayloadTooLargeException,
} from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';
import {
  InvalidEvent,
  MAX_EVENTS,
  MAX_PROOF_BYTES,
  SPEED_GENERATOR_VERSION,
  TYPING_CORE_VERSION,
  generateSpeedText,
  metrics,
  replayEvents,
  scoreLesson,
  type TypingEvent,
} from '../../../../packages/typing-core/dist/index';
import type { AuthPrincipal } from '../auth/auth.service';
import type { Prisma } from '../generated/prisma/client';
import {
  PrismaService,
  retryableTransactionError,
} from '../persistence/prisma.service';
import { requireUuid } from '../catalog/catalog.service';
import { ProgressService } from '../progress/progress.service';
import { recordDailyFish, recordLessonFish, recordSpeedRecordFish } from '../cat-house/cat-house.service';
import { approvedSpeedConfig } from '../speed/speed.service';
import { templateContent } from '../templates/templates.validation';
import {
  ASSESSMENT_SCORING_VERSION,
  assessmentSummary,
  recordAssessment,
} from './typing-assessment';

const ATTEMPT_TTL_MS = 30 * 60_000;
type TextSnapshot = {
  kind: 'TEXT';
  text: string;
  contentHash: string;
  goalWpm: number;
  minAccuracy: number;
  minPassWpm: number;
  keyboardLayout: 'US_QWERTY';
};
type IntroSnapshot = {
  kind: 'INTRO';
  text: string;
  contentHash: string;
  keyboardLayout: 'US_QWERTY';
};
type SpeedSnapshot = {
  kind: 'SPEED';
  text: string;
  contentHash: string;
  keyboardLayout: 'US_QWERTY';
  mode: 'SPEED_TIME' | 'SPEED_WORDS';
  preset: number;
  seed: number;
  wordPoolVersion: string;
  generatorVersion: string;
  punctuationEnabled: boolean;
  numbersEnabled: boolean;
};
type TemplateSnapshot = {
  kind: 'TEMPLATE';
  text: string;
  contentHash: string;
  keyboardLayout: 'US_QWERTY';
  mode: 'TEMPLATE_TEXT' | 'TEMPLATE_GAME_CONTENT';
  speedMode?: 'TIME' | 'WORDS';
  preset?: number;
};
type AssessmentSnapshot = Omit<IntroSnapshot, 'kind'> & { kind: 'ASSESSMENT' };
type Snapshot =
  | TextSnapshot
  | IntroSnapshot
  | SpeedSnapshot
  | TemplateSnapshot
  | AssessmentSnapshot;
type Proof = { eventLogVersion: 1 | 3; events: TypingEvent[] };
type IntroProof = { eventLogVersion: 2; acknowledged: true };

const error = (status: number, code: string, message: string) =>
  new HttpException({ code, message }, status);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (object(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
function snapshot(value: Prisma.JsonValue): Snapshot {
  if (
    !object(value) ||
    !['TEXT', 'INTRO', 'SPEED', 'TEMPLATE', 'ASSESSMENT'].includes(
      String(value.kind),
    ) ||
    typeof value.text !== 'string' ||
    typeof value.contentHash !== 'string' ||
    value.keyboardLayout !== 'US_QWERTY' ||
    (value.kind === 'TEXT' &&
      (typeof value.goalWpm !== 'number' ||
        typeof value.minAccuracy !== 'number' ||
        typeof value.minPassWpm !== 'number')) ||
    (value.kind === 'SPEED' &&
      (typeof value.preset !== 'number' ||
        typeof value.seed !== 'number' ||
        typeof value.wordPoolVersion !== 'string' ||
        value.generatorVersion !== SPEED_GENERATOR_VERSION ||
        typeof value.punctuationEnabled !== 'boolean' ||
        typeof value.numbersEnabled !== 'boolean' ||
        !['SPEED_TIME', 'SPEED_WORDS'].includes(String(value.mode)))) ||
    (value.kind === 'TEMPLATE' &&
      value.mode !== 'TEMPLATE_TEXT' &&
      (value.mode !== 'TEMPLATE_GAME_CONTENT' ||
        !['TIME', 'WORDS'].includes(String(value.speedMode)) ||
        typeof value.preset !== 'number'))
  )
    throw error(422, 'POLICY_MISMATCH', 'Invalid attempt snapshot');
  return value as Snapshot;
}
function proof(value: unknown): Proof {
  if (
    !object(value) ||
    (value.eventLogVersion !== 1 && value.eventLogVersion !== 3) ||
    !Array.isArray(value.events)
  )
    throw error(400, 'INVALID_EVENT_LOG', 'Invalid event log');
  if (
    value.events.length > MAX_EVENTS ||
    Buffer.byteLength(JSON.stringify(value)) > MAX_PROOF_BYTES
  )
    throw new PayloadTooLargeException({
      code: 'EVENT_LOG_TOO_LARGE',
      message: 'Event log too large',
    });
  const events =
    value.eventLogVersion === 3
      ? value.events.map((event, index) => {
          if (
            !Array.isArray(event) ||
            event.length !== (event[0] === 'INSERT' ? 3 : 2)
          )
            throw error(400, 'INVALID_EVENT_LOG', 'Invalid compact event');
          return {
            seq: index + 1,
            kind: event[0],
            activeTimeMs: event[1],
            ...(event.length === 3 ? { char: event[2] } : {}),
          };
        })
      : value.events;
  for (const event of events) {
    if (
      !object(event) ||
      !Number.isInteger(event.seq) ||
      !Number.isInteger(event.activeTimeMs) ||
      !['INSERT', 'BACKSPACE', 'PAUSE', 'RESUME', 'TIMEOUT'].includes(
        String(event.kind),
      ) ||
      (event.kind === 'INSERT' && typeof event.char !== 'string') ||
      (event.shift !== undefined && typeof event.shift !== 'boolean') ||
      (event.capsLock !== undefined && typeof event.capsLock !== 'boolean') ||
      Object.keys(event).some(
        (key) =>
          ![
            'seq',
            'kind',
            'char',
            'activeTimeMs',
            'shift',
            'capsLock',
          ].includes(key),
      )
    )
      throw error(400, 'INVALID_EVENT_LOG', 'Invalid event');
  }
  return { ...value, events } as Proof;
}
function finishProof(value: unknown): Proof | IntroProof {
  if (object(value) && value.eventLogVersion === 2) {
    if (
      value.acknowledged !== true ||
      Object.keys(value).some(
        (key) => !['eventLogVersion', 'acknowledged'].includes(key),
      )
    )
      throw error(400, 'INVALID_EVENT_LOG', 'Invalid INTRO acknowledgment');
    return value as IntroProof;
  }
  return proof(value);
}
function keyOf(value: string | undefined): string {
  if (!value || value.length > 160 || !/^[\x21-\x7e]+$/.test(value))
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Idempotency-Key is required',
    });
  return value;
}
@Injectable()
export class PracticeService implements OnModuleInit, OnModuleDestroy {
  private cleanupTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly progress: ProgressService,
  ) {}

  onModuleInit(): void {
    void this.prunePartialSnapshots().catch(() => undefined);
    void this.pruneAssessmentAttempts().catch(() => undefined);
    this.cleanupTimer = setInterval(() => {
      void this.prunePartialSnapshots().catch(() => undefined);
      void this.pruneAssessmentAttempts().catch(() => undefined);
    }, 60 * 60_000);
    this.cleanupTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  async prunePartialSnapshots(): Promise<number> {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60_000);
    const deleted = await this.prisma.practicePartialSnapshot.deleteMany({
      where: { capturedAt: { lt: cutoff } },
    });
    return deleted.count;
  }

  async start(body: unknown, userId: string) {
    if (
      !object(body) ||
      typeof body.targetId !== 'string' ||
      ![
        'LESSON',
        'SPEED_TIME',
        'SPEED_WORDS',
        'TEMPLATE_TEXT',
        'TEMPLATE_GAME_CONTENT',
        'ASSESSMENT',
      ].includes(String(body.requestedMode)) ||
      Object.keys(body).some(
        (key) =>
          ![
            'targetId',
            'requestedMode',
            'deviceSupported',
            'publicContentVersionId',
          ].includes(key),
      ) ||
      (body.publicContentVersionId !== undefined &&
        (typeof body.publicContentVersionId !== 'string' ||
          !['TEMPLATE_TEXT', 'TEMPLATE_GAME_CONTENT'].includes(
            String(body.requestedMode),
          ))) ||
      (body.deviceSupported !== undefined &&
        typeof body.deviceSupported !== 'boolean')
    )
      throw new BadRequestException({
        code: 'INVALID_MODE',
        message: 'Invalid Start request',
      });
    requireUuid(body.targetId);
    if (typeof body.publicContentVersionId === 'string')
      requireUuid(body.publicContentVersionId);
    if (body.deviceSupported === false)
      throw error(
        403,
        'UNSUPPORTED_DEVICE',
        'This device cannot start ranked practice',
      );
    if (
      body.requestedMode === 'SPEED_TIME' ||
      body.requestedMode === 'SPEED_WORDS'
    ) {
      const { targetId, requestedMode } = body;
      return this.prisma.$transaction(
        (tx) => this.startSpeed(tx, targetId, requestedMode, userId),
        { isolationLevel: 'RepeatableRead' },
      );
    }
    const target = await this.prisma.practiceTarget.findUnique({
      where: { id: body.targetId },
      include: {
        lesson: { include: { course: true } },
        customTemplate: true,
      },
    });
    if (!target || !target.currentContentVersionId)
      throw new NotFoundException({
        code: 'CONTENT_UNPUBLISHED',
        message: 'Practice target unavailable',
      });
    if (body.requestedMode === 'ASSESSMENT') {
      if (target.kind !== 'ASSESSMENT')
        throw error(404, 'CONTENT_UNPUBLISHED', 'Assessment unavailable');
      return this.startAssessment(
        target.id,
        target.currentContentVersionId,
        userId,
      );
    }
    if (
      body.requestedMode === 'TEMPLATE_TEXT' ||
      body.requestedMode === 'TEMPLATE_GAME_CONTENT'
    ) {
      if (
        typeof body.publicContentVersionId === 'string' &&
        target.customTemplateId
      ) {
        const templateId = target.customTemplateId;
        const selectedVersionId = body.publicContentVersionId;
        const mode = body.requestedMode;
        return this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM custom_templates WHERE id = ${templateId}::uuid FOR UPDATE`;
          const published = await tx.practiceTarget.findUnique({
            where: { id: target.id },
            include: {
              customTemplate: {
                include: {
                  creator: { select: { status: true, deletedAt: true } },
                },
              },
            },
          });
          if (
            !published?.publishedTemplateVersionId ||
            published.customTemplate?.visibility !== 'PUBLIC' ||
            published.customTemplate.creator.status !== 'ACTIVE' ||
            published.customTemplate.creator.deletedAt
          )
            throw error(404, 'CONTENT_UNPUBLISHED', 'Template unavailable');
          if (published.publishedTemplateVersionId !== selectedVersionId)
            throw error(
              409,
              'TEMPLATE_VERSION_CONFLICT',
              'Published template has changed',
            );
          return this.startTemplate(
            tx,
            target.id,
            selectedVersionId,
            published.customTemplate.type,
            mode,
            userId,
            templateId,
          );
        });
      }
      if (
        target.kind !== 'CUSTOM_TEMPLATE' ||
        !target.customTemplate ||
        ![
          'DRAFT_PRIVATE',
          'PENDING_REVIEW',
          'REJECTED',
          'APPROVED_PUBLISHED',
        ].includes(target.customTemplate.status)
      )
        throw error(404, 'CONTENT_UNPUBLISHED', 'Template unavailable');
      if (target.customTemplate.creatorId !== userId)
        throw error(403, 'OWNERSHIP_REQUIRED', 'Access denied');
      return this.startTemplate(
        this.prisma,
        target.id,
        target.currentContentVersionId,
        target.customTemplate.type,
        body.requestedMode,
        userId,
      );
    }
    const lesson = target?.lesson;
    if (
      !target ||
      target.kind !== 'LESSON' ||
      !lesson ||
      lesson.status !== 'PUBLISHED' ||
      !lesson.isActive ||
      lesson.course.status !== 'PUBLISHED' ||
      !target.currentContentVersionId
    )
      throw new NotFoundException({
        code: 'CONTENT_UNPUBLISHED',
        message: 'Lesson unavailable',
      });
    const version = await this.prisma.contentVersion.findFirst({
      where: { id: target.currentContentVersionId, targetId: target.id },
    });
    if (
      !version ||
      !['TEXT', 'INTRO'].includes(version.contentKind) ||
      !version.contentText ||
      !version.publishedAt ||
      sha256(version.contentText) !== version.contentHash
    )
      throw error(422, 'POLICY_MISMATCH', 'Published content is invalid');
    const isIntro = lesson.lessonType === 'INTRO';
    if (isIntro !== (version.contentKind === 'INTRO'))
      throw error(422, 'POLICY_MISMATCH', 'Lesson content kind mismatch');
    const goalWpm = lesson.goalWpm?.toNumber();
    const minAccuracy = lesson.minAccuracy?.toNumber();
    const minPassWpm = lesson.minPassWpm?.toNumber();
    if (
      !isIntro &&
      (!goalWpm || minAccuracy === undefined || minPassWpm === undefined)
    )
      throw error(422, 'POLICY_MISMATCH', 'Lesson thresholds are missing');
    const pinned: Snapshot = isIntro
      ? {
          kind: 'INTRO',
          text: version.contentText,
          contentHash: version.contentHash,
          keyboardLayout: 'US_QWERTY',
        }
      : {
          kind: 'TEXT',
          text: version.contentText,
          contentHash: version.contentHash,
          goalWpm: goalWpm!,
          minAccuracy: minAccuracy!,
          minPassWpm: minPassWpm!,
          keyboardLayout: 'US_QWERTY',
        };
    const now = new Date();
    const attempt = await this.prisma.practiceAttempt.create({
      data: {
        userId,
        targetId: target.id,
        contentVersionId: version.id,
        mode: 'LESSON',
        configSnapshot: pinned,
        scoringVersion: isIntro ? 'intro-v1' : 'lesson-v1',
        typingCoreVersion: TYPING_CORE_VERSION,
        status: 'READY',
        startedAt: now,
        expiresAt: new Date(now.getTime() + ATTEMPT_TTL_MS),
      },
    });
    return {
      attemptId: attempt.id,
      targetId: target.id,
      mode: 'LESSON',
      status: attempt.status,
      contentVersionId: version.id,
      contentHash: `sha256:${version.contentHash}`,
      content: { kind: pinned.kind, text: version.contentText },
      configSnapshot: {
        keyboardLayout: 'US_QWERTY',
        policy: isIntro ? {} : { goalWpm, minAccuracy, minPassWpm },
      },
      scoringVersion: attempt.scoringVersion,
      typingCoreVersion: attempt.typingCoreVersion,
      expiresAt: attempt.expiresAt.toISOString(),
    };
  }

  async assessment(userId: string) {
    const target = await this.prisma.practiceTarget.findFirst({
      where: { kind: 'ASSESSMENT', currentContentVersionId: { not: null } },
      select: { id: true, currentContentVersionId: true },
    });
    if (!target?.currentContentVersionId)
      throw error(404, 'CONTENT_UNPUBLISHED', 'Assessment unavailable');
    const profile = await this.prisma.typingAssessment.findFirst({
      where: {
        userId,
        testVersionId: target.currentContentVersionId,
        scoringVersion: ASSESSMENT_SCORING_VERSION,
      },
      select: { latest: true, best: true },
    });
    return {
      targetId: target.id,
      testVersionId: target.currentContentVersionId,
      scoringVersion: ASSESSMENT_SCORING_VERSION,
      latest: profile?.latest ?? null,
      best: profile?.best ?? null,
    };
  }

  private async startAssessment(
    targetId: string,
    versionId: string,
    userId: string,
  ) {
    const version = await this.prisma.contentVersion.findFirst({
      where: {
        id: versionId,
        targetId,
        contentKind: 'TEXT',
        publishedAt: { not: null },
      },
    });
    if (
      !version?.contentText ||
      sha256(version.contentText) !== version.contentHash
    )
      throw error(422, 'POLICY_MISMATCH', 'Published assessment is invalid');
    const pinned: AssessmentSnapshot = {
      kind: 'ASSESSMENT',
      text: version.contentText,
      contentHash: version.contentHash,
      keyboardLayout: 'US_QWERTY',
    };
    const now = new Date();
    const attempt = await this.prisma.practiceAttempt.create({
      data: {
        userId,
        targetId,
        contentVersionId: versionId,
        mode: 'ASSESSMENT',
        configSnapshot: pinned,
        scoringVersion: ASSESSMENT_SCORING_VERSION,
        typingCoreVersion: TYPING_CORE_VERSION,
        startedAt: now,
        expiresAt: new Date(now.getTime() + ATTEMPT_TTL_MS),
      },
    });
    return {
      attemptId: attempt.id,
      targetId,
      mode: attempt.mode,
      status: attempt.status,
      contentVersionId: version.id,
      contentHash: `sha256:${version.contentHash}`,
      content: { kind: pinned.kind, text: pinned.text },
      configSnapshot: { keyboardLayout: pinned.keyboardLayout },
      scoringVersion: attempt.scoringVersion,
      typingCoreVersion: attempt.typingCoreVersion,
      expiresAt: attempt.expiresAt.toISOString(),
    };
  }

  async pruneAssessmentAttempts() {
    await this.prisma.$transaction(async (tx) => {
      const expired = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM practice_attempts WHERE mode = 'ASSESSMENT' AND expires_at <= CURRENT_TIMESTAMP
        FOR UPDATE SKIP LOCKED
      `;
      if (!expired.length) return;
      const ids = expired.map(({ id }) => id);
      await tx.attemptFinalizationRequest.deleteMany({
        where: { attemptId: { in: ids } },
      });
      await tx.practiceAttempt.deleteMany({ where: { id: { in: ids } } });
    });
  }

  private async startTemplate(
    db: Prisma.TransactionClient,
    targetId: string,
    versionId: string,
    type: 'TEXT' | 'GAME_CONTENT',
    mode: TemplateSnapshot['mode'],
    userId: string,
    publicTemplateId?: string,
  ) {
    if (mode !== (type === 'TEXT' ? 'TEMPLATE_TEXT' : 'TEMPLATE_GAME_CONTENT'))
      throw error(
        404,
        'CONTENT_UNPUBLISHED',
        'Template unavailable for this mode',
      );
    const version = await db.contentVersion.findUnique({
      where: { id_targetId: { id: versionId, targetId } },
    });
    if (
      !version ||
      version.contentKind !== type ||
      !version.contentText ||
      (publicTemplateId && !version.publishedAt) ||
      sha256(version.contentText) !== version.contentHash
    )
      throw error(422, 'POLICY_MISMATCH', 'Template version is invalid');
    const config = object(version.configJson) ? version.configJson : {};
    const content = templateContent(
      type === 'TEXT'
        ? { text: version.contentText }
        : {
            text: version.contentText,
            mode: config.mode,
            preset: config.preset,
          },
      type,
    );
    const policy =
      'mode' in content
        ? { speedMode: content.mode, preset: content.preset }
        : {};
    let text = content.text;
    if ('mode' in content && content.mode === 'WORDS') {
      const lastWord = [...text.matchAll(/[^ ]+/g)][content.preset - 1];
      text = text.slice(0, lastWord.index + lastWord[0].length);
    }
    const pinned: TemplateSnapshot = {
      kind: 'TEMPLATE',
      text,
      contentHash: sha256(text),
      keyboardLayout: 'US_QWERTY',
      mode,
      ...policy,
    };
    const now = new Date();
    const attempt = await db.practiceAttempt.create({
      data: {
        userId,
        targetId,
        contentVersionId: version.id,
        mode,
        configSnapshot: pinned,
        scoringVersion: 'template-v1',
        typingCoreVersion: TYPING_CORE_VERSION,
        status: 'READY',
        startedAt: now,
        expiresAt: new Date(now.getTime() + ATTEMPT_TTL_MS),
      },
    });
    if (publicTemplateId)
      await db.templatePlayEvent.create({
        data: {
          attemptId: attempt.id,
          templateId: publicTemplateId,
          userId,
          eventType: 'STARTED',
        },
      });
    return {
      attemptId: attempt.id,
      targetId,
      mode,
      status: attempt.status,
      contentVersionId: version.id,
      contentHash: `sha256:${pinned.contentHash}`,
      content: { kind: 'TEXT', text },
      configSnapshot: { keyboardLayout: pinned.keyboardLayout, ...policy },
      scoringVersion: attempt.scoringVersion,
      typingCoreVersion: attempt.typingCoreVersion,
      expiresAt: attempt.expiresAt.toISOString(),
      ...(publicTemplateId ? { publicTemplateId } : {}),
    };
  }

  private async startSpeed(
    tx: Prisma.TransactionClient,
    targetId: string,
    requestedMode: 'SPEED_TIME' | 'SPEED_WORDS',
    userId: string,
  ) {
    const target = await tx.practiceTarget.findUnique({
      where: { id: targetId },
      include: { speedConfig: true },
    });
    const config = target?.speedConfig;
    if (
      target?.kind !== 'SPEED_TEST' ||
      !target.currentContentVersionId ||
      !config ||
      config.status !== 'PUBLISHED' ||
      !approvedSpeedConfig(config) ||
      requestedMode !== (config.mode === 'TIME' ? 'SPEED_TIME' : 'SPEED_WORDS')
    )
      throw new NotFoundException({
        code: 'CONTENT_UNPUBLISHED',
        message: 'Speed configuration unavailable',
      });
    const version = await tx.contentVersion.findFirst({
      where: { id: target.currentContentVersionId, targetId: target.id },
    });
    if (
      !version ||
      version.contentKind !== 'SPEED_CONFIG' ||
      !version.contentText ||
      !version.publishedAt ||
      sha256(version.contentText) !== version.contentHash ||
      config.generatorVersion !== SPEED_GENERATOR_VERSION
    )
      throw error(422, 'POLICY_MISMATCH', 'Speed content version is invalid');
    const versionConfig = version.configJson;
    if (
      !object(versionConfig) ||
      versionConfig.mode !== config.mode ||
      versionConfig.preset !==
        (config.mode === 'TIME' ? config.timeLimitSec : config.wordTarget) ||
      versionConfig.punctuationEnabled !== config.punctuationEnabled ||
      versionConfig.numbersEnabled !== config.numbersEnabled ||
      versionConfig.wordPoolVersion !== config.wordPoolVersion ||
      versionConfig.generatorVersion !== config.generatorVersion
    )
      throw error(422, 'POLICY_MISMATCH', 'Speed config version mismatch');
    const words = version.contentText.split(' ');
    const preset =
      config.mode === 'TIME' ? config.timeLimitSec! : config.wordTarget!;
    const seed = randomInt(0, 0x100000000);
    let text: string;
    try {
      text = generateSpeedText(
        words,
        seed,
        config.mode === 'TIME' ? 1200 : preset,
        config.punctuationEnabled,
        config.numbersEnabled,
      );
    } catch {
      throw error(422, 'POLICY_MISMATCH', 'Invalid speed word pool');
    }
    const pinned: SpeedSnapshot = {
      kind: 'SPEED',
      text,
      contentHash: sha256(text),
      keyboardLayout: 'US_QWERTY',
      mode: requestedMode,
      preset,
      seed,
      wordPoolVersion: config.wordPoolVersion,
      generatorVersion: config.generatorVersion,
      punctuationEnabled: config.punctuationEnabled,
      numbersEnabled: config.numbersEnabled,
    };
    const now = new Date();
    const attempt = await tx.practiceAttempt.create({
      data: {
        userId,
        targetId: target.id,
        contentVersionId: version.id,
        mode: requestedMode,
        configSnapshot: pinned,
        scoringVersion: 'speed-v1',
        typingCoreVersion: TYPING_CORE_VERSION,
        status: 'READY',
        startedAt: now,
        expiresAt: new Date(now.getTime() + ATTEMPT_TTL_MS),
      },
    });
    return {
      attemptId: attempt.id,
      targetId: target.id,
      mode: requestedMode,
      status: attempt.status,
      contentVersionId: version.id,
      contentHash: `sha256:${pinned.contentHash}`,
      content: { kind: 'TEXT', text },
      configSnapshot: {
        keyboardLayout: 'US_QWERTY',
        preset,
        seed,
        wordPoolVersion: config.wordPoolVersion,
        generatorVersion: config.generatorVersion,
        punctuationEnabled: config.punctuationEnabled,
        numbersEnabled: config.numbersEnabled,
      },
      scoringVersion: attempt.scoringVersion,
      typingCoreVersion: attempt.typingCoreVersion,
      expiresAt: attempt.expiresAt.toISOString(),
    };
  }

  async finish(
    attemptId: string,
    key: string | undefined,
    body: unknown,
    principal: AuthPrincipal,
  ) {
    requireUuid(attemptId);
    const idempotencyKey = keyOf(key);
    const checked = finishProof(body);
    return this.finalize(
      attemptId,
      idempotencyKey,
      checked,
      principal,
      'FINISH',
    );
  }

  async abandon(
    attemptId: string,
    key: string | undefined,
    body: unknown,
    principal: AuthPrincipal,
  ) {
    requireUuid(attemptId);
    const idempotencyKey = keyOf(key);
    const checked =
      body === undefined || (object(body) && Object.keys(body).length === 0)
        ? null
        : proof(body);
    return this.finalize(
      attemptId,
      idempotencyKey,
      checked,
      principal,
      'ABANDON',
    );
  }

  private async finalize(
    attemptId: string,
    idempotencyKey: string,
    body: Proof | IntroProof | null,
    principal: AuthPrincipal,
    operation: 'FINISH' | 'ABANDON',
  ): Promise<unknown> {
    const requestHash = sha256(stable(body));
    for (let retry = 0; retry < 3; retry++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM practice_attempts WHERE id = ${attemptId}::uuid FOR UPDATE`;
            const attempt = await tx.practiceAttempt.findUnique({
              where: { id: attemptId },
              include: { target: true, result: true, partialSnapshot: true },
            });
            if (!attempt)
              throw new NotFoundException({
                code: 'NOT_FOUND',
                message: 'Attempt not found',
              });
            if (attempt.userId !== principal.userId)
              throw error(403, 'OWNERSHIP_REQUIRED', 'Access denied');
            if (attempt.expiresAt <= new Date())
              throw error(410, 'ATTEMPT_EXPIRED', 'Attempt expired');
            const previous = await tx.attemptFinalizationRequest.findUnique({
              where: {
                attemptId_operation_idempotencyKey: {
                  attemptId,
                  operation,
                  idempotencyKey,
                },
              },
            });
            if (previous) {
              if (previous.requestHash !== requestHash)
                throw new ConflictException({
                  code: 'IDEMPOTENCY_CONFLICT',
                  message: 'Key already used with another payload',
                });
              return previous.responseJson;
            }
            if (!['READY', 'RUNNING', 'PAUSED'].includes(attempt.status))
              throw new ConflictException({
                code: 'ATTEMPT_ALREADY_FINALIZED',
                message: 'Attempt already finalized',
              });
            const pinned = snapshot(attempt.configSnapshot);
            if (
              sha256(pinned.text) !== pinned.contentHash ||
              attempt.typingCoreVersion !== TYPING_CORE_VERSION
            )
              throw error(
                422,
                'POLICY_MISMATCH',
                'Attempt snapshot version mismatch',
              );
            let replay = null;
            if (body && body.eventLogVersion !== 2) {
              try {
                replay = replayEvents(pinned.text, body.events);
              } catch (cause) {
                if (cause instanceof InvalidEvent)
                  throw error(400, 'INVALID_EVENT_LOG', cause.message);
                throw cause;
              }
              if (
                replay.lastActiveTimeMs >
                Date.now() - attempt.createdAt.getTime() + 2000
              )
                throw error(
                  400,
                  'INVALID_EVENT_LOG',
                  'Event time exceeds attempt lifetime',
                );
            }
            let data: Record<string, unknown>;
            if (operation === 'ABANDON') {
              const partial = replay ? metrics(replay) : null;
              await tx.practiceAttempt.update({
                where: { id: attemptId },
                data: { status: 'ABANDONED', endedAt: new Date() },
              });
              if (replay && pinned.kind !== 'ASSESSMENT')
                await tx.practicePartialSnapshot.create({
                  data: {
                    attemptId,
                    cursorPosition: replay.cursor,
                    activeTimeMs: BigInt(replay.lastActiveTimeMs),
                    partialMetricJson: {
                      effectiveWpm: partial!.effectiveWpm,
                      firstTryAccuracy: partial!.firstTryAccuracy,
                    },
                  },
                });
              data = {
                attemptId,
                status: 'ABANDONED',
                result: null,
                partial:
                  partial && pinned.kind !== 'ASSESSMENT'
                    ? {
                        cursorPosition: replay!.cursor,
                        durationMs: partial.durationMs,
                      }
                    : null,
              };
            } else if (pinned.kind === 'ASSESSMENT') {
              if (
                attempt.mode !== 'ASSESSMENT' ||
                attempt.scoringVersion !== ASSESSMENT_SCORING_VERSION
              )
                throw error(422, 'POLICY_MISMATCH', 'Assessment mode mismatch');
              const calculated = replay && metrics(replay);
              if (
                !replay ||
                !calculated?.completed ||
                calculated.durationMs <= 0 ||
                replay.paused ||
                replay.timedOut
              )
                throw error(
                  422,
                  'INVALID_SCORING_INPUT',
                  'Complete the assessment passage',
                );
              const now = new Date();
              const recorded = await recordAssessment(
                tx,
                attempt.userId,
                attempt.targetId,
                attempt.contentVersionId,
                assessmentSummary(calculated, replay, now),
              );
              await tx.practiceAttempt.update({
                where: { id: attemptId },
                data: { status: 'COMPLETED', endedAt: now },
              });
              data = { attemptId, status: 'COMPLETED', result: null, recorded };
            } else if (pinned.kind === 'INTRO') {
              if (
                !body ||
                body.eventLogVersion !== 2 ||
                attempt.scoringVersion !== 'intro-v1'
              )
                throw error(
                  400,
                  'INVALID_EVENT_LOG',
                  'INTRO requires acknowledgment proof',
                );
              const now = new Date();
              await tx.practiceAttempt.update({
                where: { id: attemptId },
                data: { status: 'COMPLETED', endedAt: now },
              });
              await tx.practiceResult.create({
                data: {
                  attemptId,
                  score: 0,
                  stars: 1,
                  passed: true,
                  verified: true,
                  eligibleForRanking: false,
                  metricJson: {},
                  scoringVersion: 'intro-v1',
                },
              });
              const lessonId = attempt.target.lessonId;
              if (!lessonId)
                throw error(422, 'POLICY_MISMATCH', 'Lesson target missing');
              await this.progress.recordLesson(
                tx,
                principal.userId,
                lessonId,
                attemptId,
                0,
                1,
                0,
                true,
                now,
              );
              data = {
                attemptId,
                status: 'COMPLETED',
                result: {
                  verified: true,
                  eligibleForRanking: false,
                  effectiveWpm: null,
                  firstTryAccuracy: null,
                  score: 0,
                  stars: 1,
                  passed: true,
                  durationMs: null,
                  scoringVersion: 'intro-v1',
                },
              };
            } else {
              if (!body || body.eventLogVersion === 2)
                throw error(400, 'INVALID_EVENT_LOG', 'Typing proof required');
              if (!replay || replay.paused)
                throw error(
                  422,
                  'INVALID_SCORING_INPUT',
                  'Attempt did not finish',
                );
              const calculated = metrics(replay);
              const isSpeed = pinned.kind === 'SPEED';
              if (isSpeed) {
                if (
                  attempt.scoringVersion !== 'speed-v1' ||
                  attempt.mode !== pinned.mode
                )
                  throw error(422, 'POLICY_MISMATCH', 'Speed mode mismatch');
                if (pinned.mode === 'SPEED_TIME') {
                  if (
                    !replay.timedOut ||
                    calculated.durationMs < pinned.preset * 1000 ||
                    calculated.durationMs > pinned.preset * 1000 + 2000 ||
                    !replay.cursor
                  )
                    throw error(
                      422,
                      'INVALID_SCORING_INPUT',
                      'TIME preset not completed',
                    );
                } else if (!calculated.completed || replay.timedOut)
                  throw error(
                    422,
                    'INVALID_SCORING_INPUT',
                    'WORDS preset not completed',
                  );
              } else if (
                pinned.kind === 'TEMPLATE' &&
                (attempt.scoringVersion !== 'template-v1' ||
                  pinned.mode !== attempt.mode ||
                  attempt.target.kind !== 'CUSTOM_TEMPLATE')
              ) {
                throw error(422, 'POLICY_MISMATCH', 'Template mode mismatch');
              } else if (
                pinned.kind === 'TEMPLATE' &&
                pinned.speedMode === 'TIME'
              ) {
                if (
                  !replay.timedOut ||
                  !replay.cursor ||
                  calculated.durationMs < pinned.preset! * 1000 ||
                  calculated.durationMs > pinned.preset! * 1000 + 2000
                )
                  throw error(
                    422,
                    'INVALID_SCORING_INPUT',
                    'TIME preset not completed',
                  );
              } else if (!calculated.completed || replay.timedOut) {
                throw error(
                  422,
                  'INVALID_SCORING_INPUT',
                  'Text is incomplete or incorrect',
                );
              }
              const lessonScore =
                pinned.kind === 'TEXT'
                  ? scoreLesson(calculated, pinned, attempt.scoringVersion)
                  : { score: null, stars: null, passed: null };
              const eligible =
                pinned.kind !== 'TEMPLATE' &&
                calculated.durationMs > 0 &&
                !calculated.hadPause;
              const comparisonGroup = isSpeed
                ? [
                    pinned.mode,
                    pinned.preset,
                    Number(pinned.punctuationEnabled),
                    Number(pinned.numbersEnabled),
                    pinned.wordPoolVersion,
                  ].join(':')
                : null;
              const now = new Date();
              const fishEarned =
                attempt.mode === 'LESSON' &&
                pinned.kind === 'TEXT' &&
                lessonScore.passed &&
                calculated.durationMs > 0 &&
                attempt.target.lessonId
                  ? await recordLessonFish(
                      tx,
                      principal.userId,
                      attempt.target.lessonId,
                      attemptId,
                    )
                  : 0;
              const dailyFishEarned = attempt.mode === 'LESSON' && calculated.durationMs > 0 && calculated.scoredCorrectCount > 0
                ? await recordDailyFish(tx, principal.userId, now)
                : 0;
              const speedRecordFishEarned = eligible && comparisonGroup
                ? await recordSpeedRecordFish(tx, principal.userId, comparisonGroup, calculated.effectiveWpm, now)
                : 0;
              await tx.practiceAttempt.update({
                where: { id: attemptId },
                data: { status: 'COMPLETED', endedAt: now },
              });
              await tx.practiceResult.create({
                data: {
                  attemptId,
                  effectiveWpm: calculated.effectiveWpm,
                  firstTryAccuracy: calculated.firstTryAccuracy,
                  accuracyFinal: calculated.accuracyFinal,
                  grossWpm: calculated.grossWpm,
                  durationMs: BigInt(calculated.durationMs),
                  scoredCorrectCount: calculated.scoredCorrectCount,
                  score: lessonScore.score,
                  stars: lessonScore.stars,
                  passed: lessonScore.passed,
                  verified: true,
                  eligibleForRanking: eligible,
                  metricJson: {
                    hadPause: calculated.hadPause,
                    ...(fishEarned ? { fishEarned } : {}),
                    ...(dailyFishEarned ? { dailyFishEarned } : {}),
                    ...(speedRecordFishEarned ? { speedRecordFishEarned } : {}),
                    ...(comparisonGroup ? { comparisonGroup } : {}),
                  },
                  scoringVersion: attempt.scoringVersion,
                },
              });
              if (pinned.kind === 'TEMPLATE') {
                const started = await tx.templatePlayEvent.findUnique({
                  where: {
                    attemptId_eventType: { attemptId, eventType: 'STARTED' },
                  },
                });
                if (started && calculated.durationMs > 0)
                  await tx.templatePlayEvent.create({
                    data: {
                      attemptId,
                      eventType: 'COMPLETED',
                      templateId: started.templateId,
                      userId: started.userId,
                    },
                  });
              }
              if (pinned.kind === 'TEXT') {
                const lessonId = attempt.target.lessonId;
                if (!lessonId)
                  throw error(422, 'POLICY_MISMATCH', 'Lesson target missing');
                await this.progress.recordLesson(
                  tx,
                  principal.userId,
                  lessonId,
                  attemptId,
                  lessonScore.score!,
                  lessonScore.stars!,
                  calculated.effectiveWpm,
                  lessonScore.passed!,
                  now,
                  eligible ? calculated.durationMs : undefined,
                );
              }
              const keyStats = new Map<
                string,
                { attempts: number; correctFirstTry: number; mistakes: number }
              >();
              replay.firstTry.forEach((first, index) => {
                if (first === null) return;
                const label = pinned.text[index];
                const count = keyStats.get(label) || {
                  attempts: 0,
                  correctFirstTry: 0,
                  mistakes: 0,
                };
                count.attempts++;
                count.correctFirstTry += Number(first);
                count.mistakes += Number(!first);
                keyStats.set(label, count);
              });
              if (keyStats.size)
                await tx.practiceKeyStat.createMany({
                  data: Array.from(keyStats, ([keyLabel, count]) => ({
                    attemptId,
                    keyLabel,
                    ...count,
                  })),
                });
              data = {
                attemptId,
                status: 'COMPLETED',
                result: {
                  verified: true,
                  eligibleForRanking: eligible,
                  effectiveWpm: calculated.effectiveWpm,
                  firstTryAccuracy: calculated.firstTryAccuracy,
                  scoredCorrectCount: calculated.scoredCorrectCount,
                  accuracyFinal: calculated.accuracyFinal,
                  score: lessonScore.score,
                  stars: lessonScore.stars,
                  passed: lessonScore.passed,
                  durationMs: calculated.durationMs,
                  scoringVersion: attempt.scoringVersion,
                  ...(fishEarned ? { fishEarned } : {}),
                  ...(dailyFishEarned ? { dailyFishEarned } : {}),
                  ...(speedRecordFishEarned ? { speedRecordFishEarned } : {}),
                  ...(comparisonGroup ? { comparisonGroup } : {}),
                },
              };
            }
            await tx.attemptFinalizationRequest.create({
              data: {
                attemptId,
                operation,
                idempotencyKey,
                requestHash,
                responseJson: data as Prisma.InputJsonValue,
                httpStatus: 200,
              },
            });
            return data;
          },
          { isolationLevel: 'Serializable' },
        );
      } catch (cause) {
        if (retryableTransactionError(cause) && retry < 2) continue;
        throw cause;
      }
    }
    throw error(
      HttpStatus.CONFLICT,
      'ATTEMPT_ALREADY_FINALIZED',
      'Could not finalize attempt',
    );
  }

  async attempt(attemptId: string, principal: AuthPrincipal) {
    requireUuid(attemptId);
    const attempt = await this.prisma.practiceAttempt.findUnique({
      where: { id: attemptId },
      include: {
        result: true,
        partialSnapshot: true,
        templatePlayEvents: {
          where: { eventType: 'STARTED' },
          select: { templateId: true },
        },
      },
    });
    if (!attempt)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Attempt not found',
      });
    if (
      attempt.userId !== principal.userId &&
      (principal.role !== 'ADMIN' ||
        attempt.mode === 'TEMPLATE_TEXT' ||
        attempt.mode === 'TEMPLATE_GAME_CONTENT' ||
        attempt.mode === 'ASSESSMENT')
    )
      throw error(403, 'OWNERSHIP_REQUIRED', 'Access denied');
    const expired =
      ['READY', 'RUNNING', 'PAUSED'].includes(attempt.status) &&
      attempt.expiresAt <= new Date();
    const metric = attempt.result?.metricJson;
    const fishEarned =
      attempt.userId === principal.userId &&
      object(metric) &&
      typeof metric.fishEarned === 'number'
        ? metric.fishEarned
        : 0;
    const bonuses = attempt.userId === principal.userId && object(metric) ? {
      ...(typeof metric.dailyFishEarned === 'number' ? { dailyFishEarned: metric.dailyFishEarned } : {}),
      ...(typeof metric.speedRecordFishEarned === 'number' ? { speedRecordFishEarned: metric.speedRecordFishEarned } : {}),
    } : {};
    return {
      attemptId: attempt.id,
      targetId: attempt.targetId,
      mode: attempt.mode,
      status: expired ? 'EXPIRED' : attempt.status,
      contentVersionId: attempt.contentVersionId,
      publicTemplateId: attempt.templatePlayEvents[0]?.templateId ?? null,
      expiresAt: attempt.expiresAt.toISOString(),
      result: attempt.result
        ? {
            verified: attempt.result.verified,
            eligibleForRanking: attempt.result.eligibleForRanking,
            effectiveWpm: attempt.result.effectiveWpm?.toNumber() ?? null,
            firstTryAccuracy:
              attempt.result.firstTryAccuracy?.toNumber() ?? null,
            scoredCorrectCount: attempt.result.scoredCorrectCount,
            score: attempt.result.score,
            stars: attempt.result.stars,
            passed: attempt.result.passed,
            durationMs: Number(attempt.result.durationMs ?? 0),
            scoringVersion: attempt.result.scoringVersion,
            ...(fishEarned ? { fishEarned } : {}),
            ...bonuses,
          }
        : null,
      partial:
        attempt.partialSnapshot &&
        attempt.partialSnapshot.capturedAt.getTime() >
          Date.now() - 30 * 24 * 60 * 60_000
          ? {
              cursorPosition: attempt.partialSnapshot.cursorPosition,
              activeTimeMs: Number(attempt.partialSnapshot.activeTimeMs),
            }
          : null,
    };
  }
}
