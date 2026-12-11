import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { page } from '../catalog/catalog.service';
import type { Prisma } from '../generated/prisma/client';
import {
  PrismaService,
  retryableTransactionError,
} from '../persistence/prisma.service';
import { AdminTemplateReviewService } from './admin-template-review.service';
import { choice, conflict, record, string, uuid } from './admin.validation';

type Actor = { userId: string; requestId: string };
const unavailable = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Resource unavailable',
  });
const denied = () =>
  new ForbiddenException({
    code: 'FORBIDDEN',
    message: 'Access denied',
  });
const statuses = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
const requestFields = {
  id: true,
  kind: true,
  status: true,
  requesterId: true,
  templateId: true,
  contentVersionId: true,
  reason: true,
  decisionReason: true,
  createdAt: true,
  resolvedAt: true,
} satisfies Prisma.ModerationRequestSelect;

@Injectable()
export class ModerationService {
  constructor(
    private readonly db: PrismaService,
    private readonly reviews: AdminTemplateReviewService,
  ) {}

  latest(userId: string, templateId: string | null) {
    return this.db.moderationRequest.findFirst({
      where: {
        requesterId: userId,
        templateId,
        kind: templateId ? 'TEMPLATE_HIDE' : 'ACCOUNT_HIDE',
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: requestFields,
    });
  }

  async submit(userId: string, templateId: string | null, body: unknown) {
    const data = record(
      body,
      templateId ? ['reason', 'contentVersionId'] : ['reason'],
    );
    const reason = string(data.reason, 'reason', 500);
    const contentVersionId = templateId ? uuid(data.contentVersionId) : null;
    const kind = templateId ? 'TEMPLATE_HIDE' : 'ACCOUNT_HIDE';
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const member = await tx.user.findUnique({
        where: { id: userId },
        select: { status: true, role: true },
      });
      if (member?.status !== 'ACTIVE' || member.role !== 'MEMBER')
        throw denied();
      if (templateId) {
        await tx.$queryRaw`SELECT id FROM custom_templates WHERE id = ${templateId}::uuid FOR UPDATE`;
        const template = await tx.customTemplate.findFirst({
          where: { id: templateId, creatorId: userId },
          select: {
            visibility: true,
            practiceTarget: { select: { publishedTemplateVersionId: true } },
          },
        });
        if (!template) throw unavailable();
        if (
          template.visibility !== 'PUBLIC' ||
          template.practiceTarget?.publishedTemplateVersionId !==
            contentVersionId
        )
          conflict('Published template has changed or is already hidden');
      }
      const pending = await tx.moderationRequest.findFirst({
        where: { requesterId: userId, templateId, kind, status: 'PENDING' },
        select: requestFields,
      });
      if (pending) {
        if (pending.contentVersionId === contentVersionId) return pending;
        conflict('Withdraw the pending request for the previous version first');
      }
      return tx.moderationRequest.create({
        data: {
          requesterId: userId,
          templateId,
          contentVersionId,
          kind,
          reason,
        },
        select: requestFields,
      });
    });
  }

  async withdraw(userId: string, id: string) {
    const where = { id, requesterId: userId };
    const row = await this.db.moderationRequest.findFirst({
      where,
      select: { id: true },
    });
    if (!row) throw unavailable();
    const changed = await this.db.moderationRequest.updateMany({
      where: { ...where, status: 'PENDING' },
      data: { status: 'WITHDRAWN', resolvedAt: new Date() },
    });
    if (!changed.count) conflict('Request has already been resolved');
    return { id, status: 'WITHDRAWN' as const };
  }

  async queue(query: Record<string, string>) {
    const p = page(query, ['status', 'cursor', 'limit'], 'moderation-requests');
    const status = choice(query.status ?? 'PENDING', 'status', statuses);
    if (
      p.cursor &&
      !(await this.db.moderationRequest.findFirst({
        where: { id: p.cursor, status },
        select: { id: true },
      }))
    )
      conflict('Request list changed. Reload the first page');
    const rows = await this.db.moderationRequest.findMany({
      where: { status },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: p.limit + 1,
      ...(p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
      select: {
        ...requestFields,
        requester: { select: { username: true, status: true } },
        template: {
          select: {
            title: true,
            practiceTarget: { select: { publishedTemplateVersionId: true } },
          },
        },
        contentVersion: { select: { versionNo: true } },
      },
    });
    const items = rows.slice(0, p.limit);
    return {
      items,
      hasMore: rows.length > p.limit,
      nextCursor: rows.length > p.limit ? p.next(items.at(-1)!.id) : null,
    };
  }

  private async serializable<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    try {
      return await this.db.$transaction(work, {
        isolationLevel: 'Serializable',
      });
    } catch (error) {
      if (retryableTransactionError(error))
        conflict('State changed. Reload and try again');
      throw error;
    }
  }

  async decide(id: string, body: unknown, actor: Actor) {
    const data = record(body, ['decision', 'reason']);
    const decision = choice(data.decision, 'decision', [
      'APPROVED',
      'REJECTED',
    ]);
    const reason = string(data.reason, 'reason', 500);
    return this.serializable(async (tx) => {
      const entry = await tx.moderationRequest.findUnique({ where: { id } });
      if (!entry) throw unavailable();
      if (entry.status !== 'PENDING')
        conflict('Request has already been resolved');
      if (decision === 'APPROVED') {
        if (entry.kind === 'ACCOUNT_HIDE') {
          await this.changeAccount(
            tx,
            entry.requesterId,
            'HIDE',
            reason,
            actor,
          );
        } else {
          await this.reviews.hidePublishedVersion(
            tx,
            entry.templateId!,
            entry.contentVersionId!,
            reason,
            actor,
          );
        }
      }
      const changed = await tx.moderationRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: decision,
          reviewerId: actor.userId,
          decisionReason: reason,
          resolvedAt: new Date(),
        },
      });
      if (!changed.count) conflict('Request has already been resolved');
      await tx.adminAuditLog.create({
        data: {
          actorId: actor.userId,
          requestId: actor.requestId,
          action: `REQUEST_${decision}`,
          targetType: entry.kind === 'ACCOUNT_HIDE' ? 'USER' : 'TEMPLATE',
          targetId: entry.templateId ?? entry.requesterId,
          beforeJson: { requestId: id, status: entry.status },
          afterJson: {
            requestId: id,
            status: decision,
            reason,
            contentVersionId: entry.contentVersionId,
          },
        },
      });
      return tx.moderationRequest.findUnique({
        where: { id },
        select: requestFields,
      });
    });
  }

  async account(id: string, body: unknown, actor: Actor) {
    const data = record(body, ['action', 'reason']);
    const action = choice(data.action, 'action', ['HIDE', 'RESTORE']);
    const reason = string(data.reason, 'reason', 500);
    return this.serializable(async (tx) => {
      const user = await this.changeAccount(tx, id, action, reason, actor);
      if (action === 'HIDE')
        await tx.moderationRequest.updateMany({
          where: { kind: 'ACCOUNT_HIDE', requesterId: id, status: 'PENDING' },
          data: {
            status: 'APPROVED',
            reviewerId: actor.userId,
            decisionReason: reason,
            resolvedAt: new Date(),
          },
        });
      return user;
    });
  }

  private async changeAccount(
    tx: Prisma.TransactionClient,
    id: string,
    action: 'HIDE' | 'RESTORE',
    reason: string,
    actor: Actor,
  ) {
    if (id === actor.userId) throw denied();
    await tx.$queryRaw`SELECT id FROM users WHERE id IN (${id}::uuid, ${actor.userId}::uuid) ORDER BY id FOR UPDATE`;
    const [user, admin] = await Promise.all([
      tx.user.findUnique({
        where: { id },
        select: { status: true, statusBeforeDeletion: true, role: true },
      }),
      tx.user.findUnique({
        where: { id: actor.userId },
        select: { status: true, role: true },
      }),
    ]);
    if (admin?.status !== 'ACTIVE' || admin.role !== 'ADMIN') throw denied();
    if (!user) throw unavailable();
    const hiding = action === 'HIDE';
    if (hiding === (user.status === 'DELETED'))
      conflict('Account visibility has already changed');
    if (
      hiding &&
      user.status === 'ACTIVE' &&
      user.role === 'ADMIN' &&
      (await tx.user.count({ where: { role: 'ADMIN', status: 'ACTIVE' } })) <= 1
    )
      conflict('Cannot hide the last active Admin');
    const now = new Date();
    // Legacy DELETED rows have no recorded previous status. Restore to SUSPENDED for review.
    const status = hiding
      ? 'DELETED'
      : (user.statusBeforeDeletion ?? 'SUSPENDED');
    const updated = await tx.user.update({
      where: { id },
      data: {
        status,
        statusBeforeDeletion: hiding ? user.status : null,
        deletedAt: hiding ? now : null,
      },
      select: { id: true, status: true, deletedAt: true },
    });
    await tx.refreshSession.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: now },
    });
    if (hiding)
      await tx.verificationToken.updateMany({
        where: { userId: id, usedAt: null },
        data: { usedAt: now },
      });
    await tx.adminAuditLog.create({
      data: {
        actorId: actor.userId,
        requestId: actor.requestId,
        action: hiding ? 'USER_SOFT_DELETE' : 'USER_RESTORE_DELETED',
        targetType: 'USER',
        targetId: id,
        beforeJson: { status: user.status },
        afterJson: { status, reason },
      },
    });
    return updated;
  }

  async hiddenActivity(id: string, query: Record<string, string>) {
    const p = page(query, ['cursor', 'limit'], 'hidden-account-activity');
    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.findFirst({
          where: { id, status: 'DELETED' },
          select: { id: true },
        });
        if (!user) throw unavailable();
        const where = { userId: id, status: 'COMPLETED' as const };
        if (
          p.cursor &&
          !(await tx.practiceAttempt.findFirst({
            where: { ...where, id: p.cursor },
            select: { id: true },
          }))
        )
          conflict('Activity list changed. Reload the first page');
        const [rows, assessment, audit] = await Promise.all([
          tx.practiceAttempt.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: p.limit + 1,
            ...(p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
            select: {
              id: true,
              mode: true,
              endedAt: true,
              result: {
                select: {
                  effectiveWpm: true,
                  firstTryAccuracy: true,
                  score: true,
                  verified: true,
                },
              },
            },
          }),
          tx.typingAssessment.findUnique({
            where: { userId: id },
            select: { latest: true, best: true },
          }),
          tx.adminAuditLog.findMany({
            where: { targetType: 'USER', targetId: id },
            select: {
              id: true,
              action: true,
              createdAt: true,
              afterJson: true,
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 20,
          }),
        ]);
        const items = rows.slice(0, p.limit);
        return {
          items,
          assessment,
          audit,
          nextCursor: rows.length > p.limit ? p.next(items.at(-1)!.id) : null,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
