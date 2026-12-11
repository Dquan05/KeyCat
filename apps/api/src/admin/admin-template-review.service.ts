import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { page, requireUuid } from '../catalog/catalog.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import {
  choice,
  optionalString,
  record,
  string,
  uuid,
} from './admin.validation';

type Actor = { userId: string; requestId: string };
const reviewConflict = (message: string) =>
  new ConflictException({ code: 'REVIEW_CONFLICT', message });

const reviewStatuses = ['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const;
const reviewSummary = {
  id: true,
  contentVersionId: true,
  title: true,
  status: true,
  submittedAt: true,
  target: {
    select: {
      publishedTemplateVersionId: true,
      customTemplate: {
        select: {
          id: true,
          type: true,
          visibility: true,
          status: true,
          creator: { select: { username: true } },
        },
      },
    },
  },
  contentVersion: {
    select: {
      versionNo: true,
      sourceName: true,
      sourceUrl: true,
      license: true,
      attribution: true,
    },
  },
} satisfies Prisma.TemplateReviewSelect;

function reviewView(
  row: Prisma.TemplateReviewGetPayload<{ select: typeof reviewSummary }>,
) {
  const { target, contentVersion, ...review } = row;
  const template = target.customTemplate;
  if (!template)
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: 'Template unavailable',
    });
  return {
    ...review,
    templateId: template.id,
    type: template.type,
    author: template.creator.username,
    publishedContentVersionId: target.publishedTemplateVersionId,
    visibility: template.visibility,
    templateStatus: template.status,
    versionNo: contentVersion.versionNo,
    sourceName: contentVersion.sourceName,
    sourceUrl: contentVersion.sourceUrl,
    license: contentVersion.license,
    attribution: contentVersion.attribution,
  };
}

@Injectable()
export class AdminTemplateReviewService {
  constructor(private readonly db: PrismaService) {}

  async list(query: Record<string, string>, requestId: string) {
    const pagination = page(
      query,
      ['status', 'cursor', 'limit'],
      'template-reviews',
    );
    const status = reviewStatuses.find(
      (value) => value === (query.status ?? 'PENDING_REVIEW'),
    );
    if (!status)
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid review status',
      });
    const where: Prisma.TemplateReviewWhereInput = {
      status,
      target: { customTemplate: { isNot: null } },
    };
    if (
      pagination.cursor &&
      !(await this.db.templateReview.findFirst({
        where: { ...where, id: pagination.cursor },
        select: { id: true },
      }))
    )
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid cursor',
      });
    const rows = await this.db.templateReview.findMany({
      where,
      select: reviewSummary,
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      take: pagination.limit + 1,
      ...(pagination.cursor
        ? { cursor: { id: pagination.cursor }, skip: 1 }
        : {}),
    });
    const items = rows.slice(0, pagination.limit).map(reviewView);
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

  async detail(templateId: string, reviewId: string) {
    requireUuid(templateId);
    requireUuid(reviewId);
    const review = await this.db.templateReview.findFirst({
      where: { id: reviewId, target: { customTemplateId: templateId } },
      select: {
        ...reviewSummary,
        reason: true,
        reviewedAt: true,
        contentVersion: {
          select: {
            ...reviewSummary.contentVersion.select,
            contentText: true,
            configJson: true,
          },
        },
      },
    });
    if (!review)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Review unavailable',
      });
    return {
      ...reviewView(review),
      content: {
        text: review.contentVersion.contentText,
        config: review.contentVersion.configJson,
      },
    };
  }

  async decide(templateId: string, body: unknown, actor: Actor) {
    requireUuid(templateId);
    const data = record(body, [
      'reviewId',
      'contentVersionId',
      'decision',
      'reason',
      'expectedStatus',
    ]);
    const reviewId = uuid(data.reviewId);
    const contentVersionId = uuid(data.contentVersionId);
    const decision = choice(data.decision, 'decision', [
      'APPROVE',
      'REJECT',
    ] as const);
    const expectedStatus = choice(data.expectedStatus, 'expectedStatus', [
      'PENDING_REVIEW',
    ] as const);
    const reason =
      decision === 'REJECT'
        ? string(data.reason, 'reason', 500)
        : optionalString(data.reason ?? null, 'reason', 500);

    return this.db.$transaction(async (tx) => {
      const template = await this.lockTemplate(tx, templateId);
      const target = template.practiceTarget;
      const review = await tx.templateReview.findFirst({
        where: { id: reviewId, targetId: target.id },
      });
      if (!review)
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Review unavailable',
        });
      if (
        review.status !== expectedStatus ||
        template.status !== 'PENDING_REVIEW'
      )
        throw reviewConflict('Review has already changed');
      if (review.contentVersionId !== contentVersionId)
        throw new ConflictException({
          code: 'TEMPLATE_VERSION_CONFLICT',
          message: 'Review is for a different version',
        });

      const status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      const now = new Date();
      const isCurrent = target.currentContentVersionId === contentVersionId;
      const templateStatus = isCurrent
        ? status === 'APPROVED'
          ? 'APPROVED_PUBLISHED'
          : 'REJECTED'
        : 'DRAFT_PRIVATE';
      const publishedContentVersionId =
        status === 'APPROVED'
          ? contentVersionId
          : target.publishedTemplateVersionId;
      const visibility = publishedContentVersionId ? 'PUBLIC' : 'PRIVATE';

      await tx.templateReview.update({
        where: { id: review.id },
        data: { status, reviewerId: actor.userId, reviewedAt: now, reason },
      });
      if (status === 'APPROVED') {
        await tx.contentVersion.updateMany({
          where: { id: contentVersionId, publishedAt: null },
          data: { publishedAt: now },
        });
        await tx.practiceTarget.update({
          where: { id: target.id },
          data: { publishedTemplateVersionId: contentVersionId },
        });
      }
      await tx.customTemplate.update({
        where: { id: templateId },
        data: { status: templateStatus, visibility },
      });
      const audit = await tx.adminAuditLog.create({
        data: {
          actorId: actor.userId,
          action: `TEMPLATE_${decision}`,
          targetType: 'TEMPLATE',
          targetId: templateId,
          requestId: actor.requestId,
          beforeJson: {
            status: review.status,
            publishedContentVersionId: target.publishedTemplateVersionId,
          },
          afterJson: {
            reviewId,
            contentVersionId,
            status,
            reason,
            publishedContentVersionId,
          },
        },
      });
      return {
        id: reviewId,
        templateId,
        contentVersionId,
        status,
        reason,
        reviewedAt: now,
        publishedContentVersionId,
        visibility,
        templateStatus,
        auditId: audit.id,
      };
    });
  }

  async hide(templateId: string, body: unknown, actor: Actor) {
    requireUuid(templateId);
    const data = record(body, ['reason', 'expectedContentVersionId']);
    const reason = string(data.reason, 'reason', 500);
    const expectedContentVersionId =
      data.expectedContentVersionId === undefined
        ? undefined
        : uuid(data.expectedContentVersionId);
    return this.db.$transaction(async (tx) => {
      const { hiddenVersionId, ...result } = await this.hidePublishedVersion(
        tx,
        templateId,
        expectedContentVersionId,
        reason,
        actor,
      );
      await tx.moderationRequest.updateMany({
        where: {
          kind: 'TEMPLATE_HIDE',
          templateId,
          status: 'PENDING',
          contentVersionId: hiddenVersionId,
        },
        data: {
          status: 'APPROVED',
          reviewerId: actor.userId,
          decisionReason: reason,
          resolvedAt: new Date(),
        },
      });
      return result;
    });
  }

  async hidePublishedVersion(
    tx: Prisma.TransactionClient,
    templateId: string,
    expectedContentVersionId: string | undefined,
    reason: string,
    actor: Actor,
  ) {
    const template = await this.lockTemplate(tx, templateId);
    const target = template.practiceTarget;
    if (
      template.visibility !== 'PUBLIC' ||
      !target.publishedTemplateVersionId ||
      (expectedContentVersionId &&
        expectedContentVersionId !== target.publishedTemplateVersionId)
    )
      throw reviewConflict(
        'Published content has changed or is already hidden',
      );
    const status =
      template.status === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : 'HIDDEN';
    await tx.practiceTarget.update({
      where: { id: target.id },
      data: { publishedTemplateVersionId: null },
    });
    await tx.customTemplate.update({
      where: { id: templateId },
      data: { status, visibility: 'PRIVATE' },
    });
    const audit = await tx.adminAuditLog.create({
      data: {
        actorId: actor.userId,
        action: 'TEMPLATE_HIDE',
        targetType: 'TEMPLATE',
        targetId: templateId,
        requestId: actor.requestId,
        beforeJson: {
          status: template.status,
          publishedContentVersionId: target.publishedTemplateVersionId,
        },
        afterJson: { status, reason, publishedContentVersionId: null },
      },
    });
    return {
      templateId,
      templateStatus: status,
      visibility: 'PRIVATE',
      publishedContentVersionId: null,
      auditId: audit.id,
      hiddenVersionId: target.publishedTemplateVersionId,
    };
  }

  private async lockTemplate(tx: Prisma.TransactionClient, templateId: string) {
    await tx.$queryRaw`SELECT id FROM custom_templates WHERE id = ${templateId}::uuid FOR UPDATE`;
    const template = await tx.customTemplate.findUnique({
      where: { id: templateId },
      include: { practiceTarget: true },
    });
    if (!template || !template.practiceTarget || template.status === 'ARCHIVED')
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Template unavailable',
      });
    return { ...template, practiceTarget: template.practiceTarget };
  }
}
