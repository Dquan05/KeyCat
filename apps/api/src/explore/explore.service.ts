import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { page, requireUuid } from '../catalog/catalog.service';
import { Prisma } from '../generated/prisma/client';
import { searchTerm, searchMatch } from '../persistence/search';
import { PrismaService } from '../persistence/prisma.service';
import {
  invalidTemplate,
  templateFields,
} from '../templates/templates.validation';

const catalog = Prisma.sql`
  SELECT template.id, template.creator_id AS "creatorId", template.type::text AS type,
    review.title, author.username AS author, version.id AS "contentVersionId",
    target.id AS "targetId", version.published_at AS "publishedAt", version.content_text AS text,
    version.config_json AS config, version.source_name AS "sourceName", version.license, version.attribution
  FROM custom_templates template
  JOIN users author ON author.id = template.creator_id
  JOIN practice_targets target ON target.custom_template_id = template.id
  JOIN content_versions version ON version.id = target.published_template_version_id AND version.target_id = target.id
  JOIN LATERAL (
    SELECT title FROM template_reviews
    WHERE target_id = target.id AND content_version_id = version.id AND status = 'APPROVED'
    ORDER BY reviewed_at DESC, id DESC LIMIT 1
  ) review ON true
  WHERE template.visibility = 'PUBLIC' AND template.status NOT IN ('ARCHIVED', 'HIDDEN') AND version.published_at IS NOT NULL
    AND author.status = 'ACTIVE' AND author.deleted_at IS NULL
`;

const playCounts = Prisma.sql`
  CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE event_type = 'STARTED') AS started,
      count(*) FILTER (WHERE event_type = 'COMPLETED') AS completed,
      count(DISTINCT event.user_id) FILTER (WHERE event_type = 'COMPLETED' AND event.user_id <> entry."creatorId") AS contributors
    FROM template_play_events event
    JOIN users player ON player.id = event.user_id AND player.status <> 'DELETED' AND player.deleted_at IS NULL
    WHERE event.template_id = entry.id
  ) counts
`;

type PublishedTemplate = {
  id: string;
  title: string;
  type: 'TEXT' | 'GAME_CONTENT';
  author: string;
  publishedAt: Date;
  contentVersionId: string;
  targetId: string;
  text: string;
  config: Prisma.JsonValue;
  sourceName: string | null;
  license: string | null;
  attribution: string | null;
  started: bigint;
  completed: bigint;
  contributors: bigint;
};

const metadata = (row: PublishedTemplate) => ({
  id: row.id,
  title: row.title,
  type: row.type,
  author: row.author,
  publishedAt: row.publishedAt,
  started: Number(row.started),
  completed: Number(row.completed),
  contributors: Number(row.contributors),
});

const unavailable = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Published template unavailable',
  });
const reportReasons = ['ABUSE', 'COPYRIGHT', 'SPAM', 'OTHER'];
const reportStatuses = ['OPEN', 'REVIEWED', 'CLOSED'] as const;
const reportWindowMs = 60 * 60_000;
const reportLimit = 5;

@Injectable()
export class ExploreService {
  constructor(private readonly db: PrismaService) {}

  async list(query: Record<string, string>, requestId: string) {
    const pagination = page(
      query,
      ['type', 'query', 'sort', 'cursor', 'limit'],
      'explore',
    );
    const term = searchTerm(query.query);
    if (
      (query.type !== undefined &&
        !['TEXT', 'GAME_CONTENT'].includes(query.type)) ||
      (query.sort !== undefined &&
        !['newest', 'oldest', 'popular'].includes(query.sort))
    )
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid Explore filter',
      });
    const popular = query.sort === 'popular';
    const oldest = query.sort === 'oldest';
    const order = oldest
      ? Prisma.sql`"publishedAt" ASC, id ASC`
      : popular
        ? Prisma.sql`completed DESC, "publishedAt" DESC, id DESC`
        : Prisma.sql`"publishedAt" DESC, id DESC`;
    const keyset = popular
      ? Prisma.sql`(entry.completed, entry."publishedAt", entry.id) < (anchor.completed, anchor."publishedAt", anchor.id)`
      : oldest
        ? Prisma.sql`(entry."publishedAt", entry.id) > (anchor."publishedAt", anchor.id)`
        : Prisma.sql`(entry."publishedAt", entry.id) < (anchor."publishedAt", anchor.id)`;
    const cursor = pagination.cursor ?? null;
    const rows = await this.db.$queryRaw<
      Array<PublishedTemplate | { id: null; missingCursor: boolean }>
    >`
      WITH filtered AS MATERIALIZED (
        ${catalog}
          ${query.type ? Prisma.sql`AND template.type::text = ${query.type}` : Prisma.empty}
          ${term ? Prisma.sql`AND (${searchMatch(Prisma.sql`review.title`, term)} OR ${searchMatch(Prisma.sql`author.username`, term)})` : Prisma.empty}
      ), candidates AS ${popular ? Prisma.sql`MATERIALIZED` : Prisma.empty} (
        SELECT entry.* ${popular ? Prisma.sql`, counts.*` : Prisma.empty}
        FROM filtered entry ${popular ? playCounts : Prisma.empty}
      ), anchor AS (SELECT * FROM candidates WHERE id = ${cursor}::uuid)
      SELECT entry.*, ${popular ? Prisma.empty : Prisma.sql`counts.*,`}
        (${cursor}::uuid IS NOT NULL AND anchor.id IS NULL) AS "missingCursor"
      FROM (SELECT 1) input LEFT JOIN anchor ON true
      LEFT JOIN LATERAL (
        SELECT entry.* FROM candidates entry
        WHERE (${cursor}::uuid IS NULL OR ${keyset})
        ORDER BY ${order} LIMIT ${pagination.limit + 1}
      ) entry ON true
      ${popular ? Prisma.empty : Prisma.sql`LEFT JOIN LATERAL (
        SELECT counts.* FROM (SELECT 1) input ${playCounts}
        WHERE entry.id IS NOT NULL
      ) counts ON true`}
      ORDER BY ${popular ? Prisma.sql`entry.completed DESC, entry."publishedAt" DESC, entry.id DESC` : oldest ? Prisma.sql`entry."publishedAt" ASC, entry.id ASC` : Prisma.sql`entry."publishedAt" DESC, entry.id DESC`}
    `;
    if (rows[0]?.id === null && rows[0].missingCursor)
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid cursor',
      });
    const matches = rows.filter(
      (row): row is PublishedTemplate => row.id !== null,
    );
    const items = matches.slice(0, pagination.limit).map(metadata);
    const hasMore = matches.length > pagination.limit;
    return {
      data: { items },
      meta: {
        requestId,
        hasMore,
        nextCursor: hasMore ? pagination.next(items.at(-1)!.id) : null,
      },
    };
  }

  async detail(id: string, authenticated: boolean) {
    requireUuid(id);
    const [row] = await this.db.$queryRaw<
      PublishedTemplate[]
    >`
      SELECT entry.*, counts.*
      FROM (${catalog} AND template.id = ${id}::uuid) entry
      ${playCounts}
    `;
    if (!row) throw unavailable();
    return {
      ...metadata(row),
      sourceName: row.sourceName,
      license: row.license,
      attribution: row.attribution,
      ...(authenticated
        ? {
            targetId: row.targetId,
            contentVersionId: row.contentVersionId,
            content: { text: row.text, config: row.config },
          }
        : {}),
    };
  }

  async report(id: string, reporterId: string, body: unknown) {
    requireUuid(id);
    const fields = templateFields(body, [
      'reasonCode',
      'description',
      'expectedContentVersionId',
    ]);
    const { reasonCode, description, expectedContentVersionId } = fields;
    if (typeof reasonCode !== 'string' || !reportReasons.includes(reasonCode))
      invalidTemplate('Invalid report reason');
    if (
      description !== undefined &&
      (typeof description !== 'string' || description.length > 1000)
    )
      invalidTemplate('Description must be at most 1,000 characters');
    if (expectedContentVersionId !== undefined) {
      if (typeof expectedContentVersionId !== 'string')
        invalidTemplate('Invalid content version');
      requireUuid(expectedContentVersionId);
    }
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`template-report:${reporterId}`}, 0))) lock`;
      await tx.$queryRaw`SELECT id FROM custom_templates WHERE id = ${id}::uuid FOR UPDATE`;
      const [row] = await tx.$queryRaw<{ contentVersionId: string }[]>`
        SELECT target.published_template_version_id AS "contentVersionId"
        FROM custom_templates template JOIN practice_targets target ON target.custom_template_id = template.id
        JOIN users author ON author.id = template.creator_id
        WHERE template.id = ${id}::uuid AND template.visibility = 'PUBLIC' AND template.status NOT IN ('HIDDEN', 'ARCHIVED')
          AND target.published_template_version_id IS NOT NULL
          AND author.status = 'ACTIVE' AND author.deleted_at IS NULL
      `;
      if (!row) throw unavailable();
      if (
        expectedContentVersionId &&
        expectedContentVersionId !== row.contentVersionId
      )
        throw new HttpException(
          {
            code: 'TEMPLATE_VERSION_CONFLICT',
            message: 'Published template has changed',
          },
          409,
        );
      const recent = await tx.templateReport.count({
        where: {
          reporterId,
          createdAt: { gt: new Date(Date.now() - reportWindowMs) },
        },
      });
      if (recent >= reportLimit)
        throw new HttpException(
          { code: 'RATE_LIMITED', message: 'Report limit reached' },
          429,
        );
      const report = await tx.templateReport.create({
        data: {
          templateId: id,
          contentVersionId: row.contentVersionId,
          reporterId,
          reasonCode,
          description: description?.trim() || null,
        },
        select: { id: true, status: true },
      });
      return { reportId: report.id, status: report.status };
    });
  }

  async listReports(query: Record<string, string>, requestId: string) {
    const pagination = page(
      query,
      ['status', 'cursor', 'limit'],
      'admin-template-reports',
    );
    const status = reportStatuses.find(
      (value) => value === (query.status ?? 'OPEN'),
    );
    if (!status)
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid report status',
      });
    if (
      pagination.cursor &&
      !(await this.db.templateReport.findFirst({
        where: { id: pagination.cursor, status },
        select: { id: true },
      }))
    )
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid cursor',
      });
    const rows = await this.db.templateReport.findMany({
      where: { status },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: pagination.limit + 1,
      ...(pagination.cursor
        ? { cursor: { id: pagination.cursor }, skip: 1 }
        : {}),
      select: {
        id: true,
        templateId: true,
        contentVersionId: true,
        reasonCode: true,
        description: true,
        status: true,
        createdAt: true,
        reporter: { select: { username: true } },
        contentVersion: { select: { versionNo: true, contentText: true } },
        template: {
          select: {
            id: true,
            title: true,
            visibility: true,
            status: true,
            practiceTarget: { select: { publishedTemplateVersionId: true } },
          },
        },
      },
    });
    const items = rows.slice(0, pagination.limit);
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

  async updateReport(
    id: string,
    body: unknown,
    actorId: string,
    requestId: string,
  ) {
    requireUuid(id);
    const fields = templateFields(body, ['status', 'notes']);
    const { status, notes } = fields;
    if (status !== 'REVIEWED' && status !== 'CLOSED')
      invalidTemplate('Invalid report status');
    if (
      notes !== undefined &&
      (typeof notes !== 'string' || notes.length > 1000)
    )
      invalidTemplate('Notes must be at most 1,000 characters');
    return this.db.$transaction(async (tx) => {
      const report = await tx.templateReport.findUnique({
        where: { id },
        select: { status: true, templateId: true, contentVersionId: true },
      });
      if (!report)
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Report unavailable',
        });
      if (report.status === 'CLOSED' || report.status === status)
        throw new HttpException(
          { code: 'REPORT_CONFLICT', message: 'Report status has changed' },
          409,
        );
      const modified = await tx.templateReport.updateMany({
        where: { id, status: report.status },
        data: { status },
      });
      if (!modified.count)
        throw new HttpException(
          { code: 'REPORT_CONFLICT', message: 'Report status has changed' },
          409,
        );
      const audit = await tx.adminAuditLog.create({
        data: {
          actorId,
          requestId,
          action: 'TEMPLATE_REPORT_UPDATE',
          targetType: 'TEMPLATE_REPORT',
          targetId: id,
          beforeJson: { status: report.status },
          afterJson: {
            status,
            notes: notes?.trim() || null,
            templateId: report.templateId,
            contentVersionId: report.contentVersionId,
          },
        },
      });
      return { id, status, auditId: audit.id };
    });
  }
}
