import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { page, requireUuid } from '../catalog/catalog.service';
import type {
  ContentVersion,
  CustomTemplate,
  PracticeTarget,
  TemplateReview,
} from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';
import { searchMatch, searchPageIds, searchTerm } from '../persistence/search';
import { PrismaService } from '../persistence/prisma.service';
import { GeminiCoachProvider } from '../practice/gemini-coach.provider';
import {
  invalidTemplate,
  templateContent,
  templateFields,
  templateTitle,
  type TemplateContent,
} from './templates.validation';

const ownerStatuses = [
  'DRAFT_PRIVATE',
  'PENDING_REVIEW',
  'REJECTED',
  'APPROVED_PUBLISHED',
  'HIDDEN',
] as const;
type OwnerStatus = (typeof ownerStatuses)[number];
const reviewTemplateLimit = 5;
const reviewSubmissionLimit = 3;
const targetWithPending = {
  include: { templateReviews: { where: { status: 'PENDING_REVIEW' } } },
} satisfies Prisma.PracticeTargetDefaultArgs;
type TemplateRow = CustomTemplate & {
  practiceTarget:
    (PracticeTarget & { templateReviews?: TemplateReview[] }) | null;
};

function summary(row: TemplateRow) {
  return {
    id: row.id,
    creatorId: row.creatorId,
    title: row.title,
    type: row.type,
    visibility: row.visibility,
    status: row.status,
    gameTypeKey: row.type === 'GAME_CONTENT' ? 'SPEED_TEST' : null,
    targetId: row.practiceTarget?.id ?? null,
    draftContentVersionId: row.practiceTarget?.currentContentVersionId ?? null,
    pendingContentVersionId:
      row.practiceTarget?.templateReviews?.[0]?.contentVersionId ?? null,
    publishedContentVersionId:
      row.practiceTarget?.publishedTemplateVersionId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function storedContent(
  row: TemplateRow,
  version: ContentVersion,
): TemplateContent {
  const config = version.configJson as {
    mode?: unknown;
    preset?: unknown;
  } | null;
  return templateContent(
    row.type === 'TEXT'
      ? { text: version.contentText }
      : {
          text: version.contentText,
          mode: config?.mode,
          preset: config?.preset,
        },
    row.type,
  );
}

@Injectable()
export class TemplatesService {
  constructor(private readonly db: PrismaService) {}

  async list(userId: string, query: Record<string, string>, requestId: string) {
    const pagination = page(
      query,
      ['type', 'status', 'sort', 'cursor', 'limit', 'query'],
      'my-templates',
    );
    if (
      (query.type !== undefined &&
        !['TEXT', 'GAME_CONTENT'].includes(query.type)) ||
      (query.status !== undefined &&
        !ownerStatuses.some((status) => status === query.status)) ||
      (query.sort !== undefined &&
        !['createdAt', '-createdAt'].includes(query.sort))
    )
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Unsupported template filter',
      });
    const term = searchTerm(query.query);
    const order = query.sort === 'createdAt' ? 'asc' : 'desc';
    const ids = term ? await searchPageIds(this.db, Prisma.sql`
      SELECT id, created_at FROM custom_templates
      WHERE creator_id = ${userId}::uuid
        AND status::text IN (${Prisma.join(query.status ? [query.status] : [...ownerStatuses])})
        ${query.type ? Prisma.sql`AND type::text = ${query.type}` : Prisma.empty}
        AND ${searchMatch(Prisma.sql`title`, term)}
    `, Prisma.sql`created_at`, order === 'asc', pagination) : null;
    const where: Prisma.CustomTemplateWhereInput = {
      creatorId: userId,
      ...(ids ? { id: { in: ids } } : {}),
      status: query.status
        ? (query.status as OwnerStatus)
        : { in: [...ownerStatuses] },
      ...(query.type ? { type: query.type as CustomTemplate['type'] } : {}),
    };
    if (
      !ids && pagination.cursor &&
      !(await this.db.customTemplate.findFirst({
        where: { ...where, id: pagination.cursor },
      }))
    )
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid cursor',
      });
    const rows = await this.db.customTemplate.findMany({
      where,
      include: { practiceTarget: targetWithPending },
      orderBy: [{ createdAt: order }, { id: order }],
      take: pagination.limit + 1,
      ...(!ids && pagination.cursor
        ? { cursor: { id: pagination.cursor }, skip: 1 }
        : {}),
    });
    const items = rows.slice(0, pagination.limit).map(summary);
    const hasMore = rows.length > pagination.limit;
    return {
      data: { items },
      meta: {
        requestId,
        hasMore,
        nextCursor: hasMore ? pagination.next(items.at(-1)!.id) : null,
      },
    };
  }

  async detail(id: string, userId: string) {
    const row = await this.owned(this.db, requireUuid(id), userId);
    const version = await this.version(this.db, row);
    const personalBest =
      row.type === 'GAME_CONTENT'
        ? await this.db.practiceResult.findFirst({
            where: {
              verified: true,
              effectiveWpm: { not: null },
              attempt: {
                userId,
                targetId: version.targetId,
                contentVersionId: version.id,
                mode: 'TEMPLATE_GAME_CONTENT',
                status: 'COMPLETED',
              },
            },
            orderBy: [
              { effectiveWpm: 'desc' },
              { finalizedAt: 'asc' },
              { attemptId: 'asc' },
            ],
            select: {
              attemptId: true,
              effectiveWpm: true,
              firstTryAccuracy: true,
              finalizedAt: true,
            },
          })
        : null;
    const rejection =
      row.status === 'REJECTED'
        ? await this.db.templateReview.findFirst({
            where: {
              targetId: version.targetId,
              contentVersionId: version.id,
              status: 'REJECTED',
            },
            orderBy: [{ reviewedAt: 'desc' }, { id: 'desc' }],
            select: { reason: true },
          })
        : null;
    return {
      ...summary(row),
      content: storedContent(row, version),
      reviewReason: rejection?.reason ?? null,
      personalBest: personalBest && {
        ...personalBest,
        effectiveWpm: personalBest.effectiveWpm?.toNumber() ?? null,
        firstTryAccuracy: personalBest.firstTryAccuracy?.toNumber() ?? null,
      },
    };
  }

  async create(userId: string, body: unknown) {
    const fields = templateFields(body, [
      'title',
      'type',
      'content',
      'gameTypeKey',
    ]);
    const { type } = fields;
    if (type !== 'TEXT' && type !== 'GAME_CONTENT')
      invalidTemplate('Unsupported template type');
    if (
      fields.gameTypeKey !== undefined &&
      (type !== 'GAME_CONTENT' || fields.gameTypeKey !== 'SPEED_TEST')
    )
      invalidTemplate('Unsupported game type');
    const content = templateContent(fields.content, type);
    const title = templateTitle(fields.title);
    return this.db.$transaction((tx) =>
      this.createDraft(tx, userId, title, type, content),
    );
  }

  async createWeakKeyDrill(userId: string, locale: unknown) {
    if (locale !== 'vi' && locale !== 'en') invalidTemplate('Invalid drill language');
    const rows = await this.db.$queryRaw<{ key: string }[]>`
      SELECT lower(stat.key_label) AS key
      FROM practice_key_stats stat
      JOIN practice_attempts attempt ON attempt.id = stat.attempt_id
      JOIN practice_results result ON result.attempt_id = attempt.id
      WHERE attempt.user_id = ${userId}::uuid AND result.verified
        AND attempt.ended_at >= now() - INTERVAL '7 days'
        AND stat.key_label ~ '^[a-zA-Z0-9]$'
      GROUP BY lower(stat.key_label)
      HAVING sum(stat.attempts) >= 3 AND sum(stat.mistakes) > 0
      ORDER BY sum(stat.mistakes)::numeric / sum(stat.attempts) DESC, sum(stat.mistakes) DESC, key
      LIMIT 5`;
    const keys = rows.map(({ key }) => key);
    if (!keys.length) throw new HttpException({
      code: 'INSUFFICIENT_KEY_STATS', message: 'Complete more practice to build a drill for your weak keys',
    }, 409);
    const phrases = keys.map((key, index) => {
      const next = keys[(index + 1) % keys.length];
      return [key.repeat(2), key + next + key, 'f' + key + 'j', next + key + next].join(' ');
    });
    const fallback = [...phrases, ...phrases.slice().reverse(), ...phrases].join('\n');
    const text = await this.geminiDrill(userId, locale, keys).catch(() => null) ?? fallback;
    return this.create(userId, {
      type: 'TEXT',
      title: `${locale === 'vi' ? 'Luyện phím' : 'Weak key drill'}: ${keys.join(', ')}`,
      content: { text },
    });
  }

  private async geminiDrill(userId: string, locale: 'vi' | 'en', keys: string[]) {
    if (process.env.ASSESSMENT_AI_MODE !== 'gemini' || !process.env.GEMINI_MEMBER_API_KEY) return null;
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const allowed = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended('assessment-coach:drill', 0))) guard`;
      const [projectUsed, accountUsed] = await Promise.all([
        tx.assessmentAnalysisReceipt.count({ where: { channel: 'drill', day } }),
        tx.assessmentAnalysisReceipt.count({ where: { channel: 'drill', day, actorId: userId } }),
      ]);
      if (projectUsed >= 20 || accountUsed >= 3) return false;
      await tx.assessmentAnalysisReceipt.create({ data: {
        channel: 'drill', day, actorId: userId, key: randomUUID(),
        fingerprint: createHash('sha256').update(JSON.stringify({ locale, keys })).digest('hex'),
      } });
      return true;
    });
    if (!allowed) return null;
    const candidate = await new GeminiCoachProvider().drill(locale, keys);
    if (candidate.length < 30 || candidate.length > 240 ||
        !keys.every((key) => candidate.toLowerCase().split(key).length >= 4)) return null;
    return templateContent({ text: candidate }, 'TEXT').text;
  }

  async update(id: string, userId: string, body: unknown) {
    requireUuid(id);
    const fields = templateFields(body, [
      'title',
      'content',
      'expectedVersionId',
    ]);
    if (
      typeof fields.expectedVersionId !== 'string' ||
      (fields.title === undefined && fields.content === undefined)
    )
      invalidTemplate('Provide expectedVersionId and the changes');
    const expectedVersionId = requireUuid(fields.expectedVersionId);
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, id, userId);
      const row = await this.owned(tx, id, userId);
      const current = await this.version(tx, row);
      if (current.id !== expectedVersionId)
        throw new ConflictException({
          code: 'TEMPLATE_VERSION_CONFLICT',
          message: 'Template has changed',
        });
      const title =
        fields.title === undefined ? row.title : templateTitle(fields.title);
      const content =
        fields.content === undefined
          ? storedContent(row, current)
          : templateContent(fields.content, row.type);
      const practiceTarget = await this.writeVersion(
        tx,
        current.targetId,
        userId,
        row.type,
        current.versionNo + 1,
        content,
      );
      const updated = await tx.customTemplate.update({
        where: { id },
        data: {
          title,
          ...(row.status !== 'PENDING_REVIEW'
            ? { status: 'DRAFT_PRIVATE' }
            : {}),
        },
      });
      return {
        ...summary({
          ...updated,
          practiceTarget: {
            ...practiceTarget,
            templateReviews: row.practiceTarget?.templateReviews,
          },
        }),
        content,
      };
    });
  }

  async clone(id: string, userId: string, body: unknown) {
    requireUuid(id);
    const fields = templateFields(body ?? {}, ['title']);
    return this.db.$transaction(async (tx) => {
      const row = await this.owned(tx, id, userId);
      const content = storedContent(row, await this.version(tx, row));
      const title =
        fields.title === undefined ? row.title : templateTitle(fields.title);
      return this.createDraft(tx, userId, title, row.type, content);
    });
  }

  async archive(id: string, userId: string) {
    requireUuid(id);
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, userId);
      const row = await this.owned(tx, id, userId);
      if (row.status === 'PENDING_REVIEW')
        throw new ConflictException({
          code: 'REVIEW_CONFLICT',
          message: 'Template is awaiting review',
        });
      if (row.practiceTarget?.publishedTemplateVersionId)
        throw new ConflictException({
          code: 'REVIEW_CONFLICT',
          message: 'Public templates require Admin approval to hide',
        });
      await tx.customTemplate.update({
        where: { id },
        data: { status: 'ARCHIVED', visibility: 'PRIVATE' },
      });
    });
  }

  async submit(id: string, userId: string, body: unknown) {
    requireUuid(id);
    const fields = templateFields(body, ['contentVersionId']);
    if (typeof fields.contentVersionId !== 'string')
      invalidTemplate('Provide contentVersionId');
    const versionId = requireUuid(fields.contentVersionId);
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, id, userId);
      const row = await this.owned(tx, id, userId);
      const pending = row.practiceTarget?.templateReviews[0];
      if (pending) {
        if (pending.contentVersionId === versionId)
          return { ...summary(row), reviewId: pending.id };
        throw new ConflictException({
          code: 'REVIEW_CONFLICT',
          message: 'Another version is awaiting review',
        });
      }
      const version = await this.version(tx, row);
      if (version.id !== versionId)
        throw new ConflictException({
          code: 'TEMPLATE_VERSION_CONFLICT',
          message: 'Template has changed',
        });
      if (
        row.status === 'HIDDEN' ||
        version.id === row.practiceTarget?.publishedTemplateVersionId
      )
        throw new ConflictException({
          code: 'REVIEW_CONFLICT',
          message: 'Save a new draft before submitting for review',
        });
      storedContent(row, version);
      await this.checkSubmissionLimit(tx, userId, version.targetId);
      const review = await tx.templateReview.create({
        data: {
          targetId: version.targetId,
          contentVersionId: version.id,
          title: row.title,
        },
      });
      const updated = await tx.customTemplate.update({
        where: { id },
        data: { status: 'PENDING_REVIEW' },
      });
      return {
        ...summary({ ...row, ...updated }),
        pendingContentVersionId: review.contentVersionId,
        reviewId: review.id,
      };
    });
  }

  private async checkSubmissionLimit(
    tx: Prisma.TransactionClient,
    userId: string,
    targetId: string,
  ) {
    // Serialize submissions across all templates owned by this Member.
    await tx.$queryRaw`SELECT 1::int FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`template-review:${userId}`}, 0))) lock`;
    const [limits] = await tx.$queryRaw<
      {
        dailyTemplates: number;
        submittedToday: boolean;
        recentSubmissions: number;
        coolingDown: boolean;
      }[]
    >`
      WITH today AS (
        SELECT DISTINCT review.target_id
        FROM template_reviews review
        JOIN practice_targets target ON target.id = review.target_id
        JOIN custom_templates template ON template.id = target.custom_template_id
        WHERE template.creator_id = ${userId}::uuid
          AND review.submitted_at >= date_trunc('day', statement_timestamp(), 'Asia/Ho_Chi_Minh')
      )
      SELECT
        (SELECT count(*)::int FROM today) AS "dailyTemplates",
        EXISTS (SELECT 1 FROM today WHERE target_id = ${targetId}::uuid) AS "submittedToday",
        count(*) FILTER (WHERE submitted_at > statement_timestamp() - interval '24 hours')::int AS "recentSubmissions",
        coalesce(bool_or(status = 'REJECTED' AND reviewed_at > statement_timestamp() - interval '6 hours'), false) AS "coolingDown"
      FROM template_reviews WHERE target_id = ${targetId}::uuid
    `;
    const message = limits.coolingDown
      ? 'Wait 6 hours after rejection before submitting this template again'
      : limits.recentSubmissions >= reviewSubmissionLimit
        ? 'This template has reached its 24-hour submission limit'
        : !limits.submittedToday && limits.dailyTemplates >= reviewTemplateLimit
          ? 'You have reached the daily limit for distinct templates'
          : null;
    if (message)
      throw new HttpException({ code: 'RATE_LIMITED', message }, 429);
  }

  private async owned(
    tx: Prisma.TransactionClient,
    id: string,
    userId: string,
  ) {
    const row = await tx.customTemplate.findUnique({
      where: { id },
      include: { practiceTarget: targetWithPending },
    });
    if (!row || !ownerStatuses.some((status) => status === row.status))
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Template unavailable',
      });
    if (row.creatorId !== userId)
      throw new ForbiddenException({
        code: 'OWNERSHIP_REQUIRED',
        message: 'Access denied',
      });
    return row;
  }

  private async lock(tx: Prisma.TransactionClient, id: string, userId: string) {
    await tx.$queryRaw`SELECT id FROM custom_templates WHERE id = ${id}::uuid AND creator_id = ${userId}::uuid FOR UPDATE`;
  }

  private async version(tx: Prisma.TransactionClient, row: TemplateRow) {
    const target = row.practiceTarget;
    const version =
      target?.currentContentVersionId &&
      (await tx.contentVersion.findUnique({
        where: {
          id_targetId: {
            id: target.currentContentVersionId,
            targetId: target.id,
          },
        },
      }));
    if (!version || version.contentKind !== row.type)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Template content unavailable',
      });
    return version;
  }

  private async createDraft(
    tx: Prisma.TransactionClient,
    userId: string,
    title: string,
    type: CustomTemplate['type'],
    content: TemplateContent,
  ) {
    if (type === 'GAME_CONTENT')
      invalidTemplate('Creating new Speed Test templates is unavailable');
    const row = await tx.customTemplate.create({
      data: { creatorId: userId, title, type },
    });
    const target = await tx.practiceTarget.create({
      data: { kind: 'CUSTOM_TEMPLATE', customTemplateId: row.id },
    });
    const practiceTarget = await this.writeVersion(
      tx,
      target.id,
      userId,
      type,
      1,
      content,
    );
    return { ...summary({ ...row, practiceTarget }), content };
  }

  private async writeVersion(
    tx: Prisma.TransactionClient,
    targetId: string,
    userId: string,
    type: CustomTemplate['type'],
    versionNo: number,
    content: TemplateContent,
  ) {
    const version = await tx.contentVersion.create({
      data: {
        targetId,
        versionNo,
        contentKind: type,
        contentText: content.text,
        contentHash: createHash('sha256').update(content.text).digest('hex'),
        createdById: userId,
        configJson:
          'mode' in content
            ? { mode: content.mode, preset: content.preset }
            : {},
      },
    });
    return tx.practiceTarget.update({
      where: { id: targetId },
      data: { currentContentVersionId: version.id },
    });
  }
}
