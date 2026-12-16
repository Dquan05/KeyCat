import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { searchMatch, searchPageIds, searchTerm } from '../persistence/search';
import { page } from '../catalog/catalog.service';
import { isProjectImage, requireMediaAssets } from '../media/media-paths';
import { PrismaService } from '../persistence/prisma.service';
import {
  boolean,
  choice,
  conflict,
  invalid,
  record,
  safeUrl,
  string,
  themeTokens,
  uuid,
} from './admin.validation';

type Actor = { userId: string; requestId: string };
const notFound = (): never => {
  throw new NotFoundException({
    code: 'NOT_FOUND',
    message: 'Resource not found',
  });
};
const userSelect = {
  id: true,
  email: true,
  username: true,
  displayName: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
} as const;
const safeUser = (
  user: { emailVerifiedAt: Date | null } & Record<string, unknown>,
) => ({
  ...user,
  emailVerified: !!user.emailVerifiedAt,
  emailVerifiedAt: undefined,
});
const allowedSettings = ['maintenanceNotice', 'footerText'] as const;

@Injectable()
export class AdminOperationsService {
  constructor(private readonly db: PrismaService) {}
  private audit(
    tx: Prisma.TransactionClient,
    actor: Actor,
    action: string,
    targetType: string,
    targetId: string | null,
    before: unknown,
    after: unknown,
  ) {
    return tx.adminAuditLog.create({
      data: {
        actorId: actor.userId,
        requestId: actor.requestId,
        action,
        targetType,
        targetId,
        beforeJson: before as Prisma.InputJsonValue,
        afterJson: after as Prisma.InputJsonValue,
      },
    });
  }
  async overview() {
    const [
      usersTotal,
      usersActive,
      usersSuspended,
      usersDeleted,
      coursesTotal,
      lessonsTotal,
      lessonsPublished,
      lessonsDraft,
      speedConfigsPublished,
      shopItemsTotal,
      pendingTemplateReviews,
      openTemplateReports,
      pendingHideRequests,
      recentAuditLogs,
    ] = await Promise.all([
      this.db.user.count(),
      this.db.user.count({ where: { status: 'ACTIVE' } }),
      this.db.user.count({ where: { status: 'SUSPENDED' } }),
      this.db.user.count({ where: { status: 'DELETED' } }),
      this.db.course.count(),
      this.db.lesson.count(),
      this.db.lesson.count({ where: { status: 'PUBLISHED' } }),
      this.db.lesson.count({ where: { status: 'DRAFT' } }),
      this.db.speedTestConfig.count({ where: { status: 'PUBLISHED' } }),
      this.db.shopItem.count({ where: { active: true } }),
      this.db.templateReview.count({
        where: {
          status: 'PENDING_REVIEW',
          target: { customTemplate: { isNot: null } },
        },
      }),
      this.db.templateReport.count({ where: { status: 'OPEN' } }),
      this.db.moderationRequest.count({ where: { status: 'PENDING' } }),
      this.db.adminAuditLog.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 8,
        select: {
          id: true,
          actorId: true,
          actor: { select: { username: true, displayName: true } },
          action: true,
          targetType: true,
          targetId: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      counts: {
        usersTotal,
        usersActive,
        usersSuspended,
        usersDeleted,
        coursesTotal,
        lessonsTotal,
        lessonsPublished,
        lessonsDraft,
        speedConfigsPublished,
        shopItemsTotal,
        pendingTemplateReviews,
        openTemplateReports,
        pendingHideRequests,
      },
      recentAuditLogs,
    };
  }
  async publicSiteConfig() {
    const now = new Date();
    const [settings, banners] = await Promise.all([
      this.db.siteSetting.findMany({
        where: { key: { in: [...allowedSettings] } },
        select: { key: true, valueJson: true },
      }),
      this.db.banner.findMany({
        where: {
          status: 'PUBLISHED',
          AND: [
            { OR: [{ publishedFrom: null }, { publishedFrom: { lte: now } }] },
            { OR: [{ publishedTo: null }, { publishedTo: { gte: now } }] },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          imageUrl: true,
          targetUrl: true,
        },
      }),
    ]);
    const map = Object.fromEntries(
      settings.map((item) => [
        item.key,
        typeof item.valueJson === 'string' ? item.valueJson : '',
      ]),
    );
    return {
      maintenanceNotice: map.maintenanceNotice ?? '',
      footerText: map.footerText ?? '',
      banners,
    };
  }
  async users(query: Record<string, string>) {
    const p = page(
      query,
      ['status', 'role', 'query', 'cursor', 'limit'],
      'admin-users',
    );
    const status = query.status
      ? choice(query.status, 'status', [
          'ACTIVE',
          'SUSPENDED',
          'DELETED',
        ] as const)
      : undefined;
    const role = query.role
      ? choice(query.role, 'role', ['MEMBER', 'ADMIN'] as const)
      : undefined;
    const term = searchTerm(query.query);
    const ids = term ? await searchPageIds(this.db, Prisma.sql`
      SELECT id, created_at FROM users
      WHERE (${searchMatch(Prisma.sql`username`, term)}
        OR ${searchMatch(Prisma.sql`display_name`, term)}
        OR ${searchMatch(Prisma.sql`email`, term)})
      ${status ? Prisma.sql`AND status::text = ${status}` : Prisma.empty}
      ${role ? Prisma.sql`AND role::text = ${role}` : Prisma.empty}
    `, Prisma.sql`created_at`, false, p) : null;
    const where: Prisma.UserWhereInput = {
      ...(status ? { status } : {}),
      ...(role ? { role } : {}),
      ...(ids ? { id: { in: ids } } : {}),
    };
    if (
      !ids && p.cursor &&
      !(await this.db.user.findFirst({ where: { ...where, id: p.cursor } }))
    )
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid cursor',
      });
    const rows = await this.db.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: p.limit + 1,
      ...(!ids && p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
      select: userSelect,
    });
    const hasMore = rows.length > p.limit;
    const items = rows.slice(0, p.limit);
    return {
      items: items.map(safeUser),
      hasMore,
      nextCursor: hasMore ? p.next(items.at(-1)!.id) : null,
    };
  }
  async userStatus(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, ['status', 'reason']);
    const status = choice(data.status, 'status', [
      'ACTIVE',
      'SUSPENDED',
    ] as const);
    const reason = string(data.reason, 'reason', 500);
    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id },
          select: userSelect,
        });
        if (!user) return notFound();
        if (user.status === 'DELETED')
          invalid(
            'Use the account visibility endpoint to restore a deleted account',
          );
        if (user.status === status) conflict('Account already has this status');
        if (status === 'SUSPENDED' && user.role === 'ADMIN') {
          const admins = await tx.user.count({
            where: { role: 'ADMIN', status: 'ACTIVE' },
          });
          if (admins <= 1) conflict('Cannot suspend the last active Admin');
        }
        const now = new Date();
        const updated = await tx.user.update({
          where: { id },
          data: { status },
          select: userSelect,
        });
        if (status === 'SUSPENDED')
          await tx.refreshSession.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: now },
          });
        await this.audit(
          tx,
          actor,
          status === 'SUSPENDED' ? 'USER_SUSPEND' : 'USER_RESTORE',
          'USER',
          id,
          { status: user.status },
          { status, reason },
        );
        return safeUser(updated);
      },
      { isolationLevel: 'Serializable' },
    );
  }
  async auditLogs(query: Record<string, string>) {
    const p = page(
      query,
      ['actorId', 'action', 'from', 'to', 'cursor', 'limit'],
      'admin-audit',
    );
    const actorId = query.actorId ? uuid(query.actorId) : undefined;
    const action = query.action
      ? string(query.action, 'action', 80)
      : undefined;
    const from = query.from ? new Date(query.from) : undefined,
      to = query.to ? new Date(query.to) : undefined;
    if (
      (from && Number.isNaN(from.getTime())) ||
      (to && Number.isNaN(to.getTime())) ||
      (from && to && from > to)
    )
      invalid('Invalid date range');
    const where: Prisma.AdminAuditLogWhereInput = {
      ...(actorId ? { actorId } : {}),
      ...(action ? { action } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };
    if (
      p.cursor &&
      !(await this.db.adminAuditLog.findFirst({
        where: { ...where, id: p.cursor },
      }))
    )
      throw new BadRequestException({
        code: 'INVALID_FILTER',
        message: 'Invalid cursor',
      });
    const rows = await this.db.adminAuditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: p.limit + 1,
      ...(p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        actorId: true,
        actor: { select: { username: true, displayName: true } },
        action: true,
        targetType: true,
        targetId: true,
        beforeJson: true,
        afterJson: true,
        requestId: true,
        createdAt: true,
      },
    });
    const hasMore = rows.length > p.limit;
    const items = rows.slice(0, p.limit);
    return {
      items,
      hasMore,
      nextCursor: hasMore ? p.next(items.at(-1)!.id) : null,
    };
  }
  themes() {
    return this.db.theme.findMany({ orderBy: { themeKey: 'asc' } });
  }
  async createTheme(body: unknown, actor: Actor) {
    const data = record(body, ['themeKey', 'name', 'tokensJson', 'isActive']);
    const themeKey = choice(data.themeKey, 'themeKey', [
      'light',
      'dark',
    ] as const);
    const name = string(data.name, 'name', 100),
      tokensJson = themeTokens(data.tokensJson),
      isActive = boolean(data.isActive, 'isActive');
    return this.db.$transaction(async (tx) => {
      if (await tx.theme.findUnique({ where: { themeKey } }))
        conflict('Theme exists');
      const row = await tx.theme.create({
        data: { themeKey, name, tokensJson, isActive },
      });
      await this.audit(
        tx,
        actor,
        'THEME_CREATE',
        'THEME',
        row.id,
        {},
        { themeKey, name, tokensJson, isActive },
      );
      return row;
    });
  }
  async patchTheme(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const data = record(body, ['name', 'tokensJson', 'isActive']);
    if (!Object.keys(data).length) invalid('No changes');
    const change: Prisma.ThemeUpdateInput = {};
    if ('name' in data) change.name = string(data.name, 'name', 100);
    if ('tokensJson' in data) change.tokensJson = themeTokens(data.tokensJson);
    if ('isActive' in data)
      change.isActive = boolean(data.isActive, 'isActive');
    return this.db.$transaction(async (tx) => {
      const before = await tx.theme.findUnique({ where: { id } });
      if (!before) return notFound();
      const row = await tx.theme.update({ where: { id }, data: change });
      await this.audit(
        tx,
        actor,
        'THEME_UPDATE',
        'THEME',
        id,
        {
          name: before.name,
          tokensJson: before.tokensJson,
          isActive: before.isActive,
        },
        { name: row.name, tokensJson: row.tokensJson, isActive: row.isActive },
      );
      return row;
    });
  }
  banners() {
    return this.db.banner.findMany({ orderBy: { createdAt: 'desc' } });
  }
  private bannerData(value: unknown, partial: boolean) {
    const data = record(value, [
      'title',
      'imageUrl',
      'targetUrl',
      'status',
      'publishedFrom',
      'publishedTo',
    ]);
    if (partial && !Object.keys(data).length) invalid('No changes');
    const result: Record<string, unknown> = {};
    if (!partial || 'title' in data) result.title = string(data.title, 'title');
    if (!partial || 'imageUrl' in data) {
      const imageUrl = string(data.imageUrl, 'imageUrl', 2048);
      if (!isProjectImage(imageUrl))
        invalid('Banner image must use an internal asset path');
      result.imageUrl = imageUrl;
    }
    if ('targetUrl' in data) {
      const targetUrl =
        data.targetUrl === null
          ? null
          : safeUrl(data.targetUrl, 'targetUrl', true);
      if (targetUrl && !targetUrl.startsWith('/'))
        invalid('Banner target must be an internal route');
      result.targetUrl = targetUrl;
    }
    if ('status' in data)
      result.status = choice(data.status, 'status', [
        'DRAFT',
        'PUBLISHED',
        'ARCHIVED',
      ] as const);
    for (const key of ['publishedFrom', 'publishedTo'] as const)
      if (key in data) {
        if (data[key] === null) result[key] = null;
        else {
          const date = new Date(string(data[key], key, 40));
          if (Number.isNaN(date.getTime())) invalid(`Invalid ${key}`);
          result[key] = date;
        }
      }
    return result;
  }
  async createBanner(body: unknown, actor: Actor) {
    const data = this.bannerData(
      body,
      false,
    ) as Prisma.BannerUncheckedCreateInput;
    if (
      data.publishedFrom &&
      data.publishedTo &&
      data.publishedFrom >= data.publishedTo
    )
      invalid('Invalid banner window');
    return this.db.$transaction(async (tx) => {
      await requireMediaAssets(tx, [data.imageUrl]);
      const row = await tx.banner.create({ data });
      await this.audit(
        tx,
        actor,
        'BANNER_CREATE',
        'BANNER',
        row.id,
        {},
        {
          title: row.title,
          imageUrl: row.imageUrl,
          targetUrl: row.targetUrl,
          status: row.status,
        },
      );
      return row;
    });
  }
  async patchBanner(id: string, body: unknown, actor: Actor) {
    uuid(id);
    const change = this.bannerData(
      body,
      true,
    ) as Prisma.BannerUncheckedUpdateInput;
    return this.db.$transaction(async (tx) => {
      const before = await tx.banner.findUnique({ where: { id } });
      if (!before) return notFound();
      const from =
        change.publishedFrom === undefined
          ? before.publishedFrom
          : (change.publishedFrom as Date | null);
      const to =
        change.publishedTo === undefined
          ? before.publishedTo
          : (change.publishedTo as Date | null);
      if (from && to && from >= to) invalid('Invalid banner window');
      await requireMediaAssets(tx, [change.imageUrl]);
      const row = await tx.banner.update({ where: { id }, data: change });
      await this.audit(
        tx,
        actor,
        'BANNER_UPDATE',
        'BANNER',
        id,
        {
          status: before.status,
          imageUrl: before.imageUrl,
          targetUrl: before.targetUrl,
        },
        {
          status: row.status,
          imageUrl: row.imageUrl,
          targetUrl: row.targetUrl,
        },
      );
      return row;
    });
  }
  async siteSettings() {
    const items = await this.db.siteSetting.findMany({
      where: { key: { in: [...allowedSettings] } },
      select: { key: true, valueJson: true, updatedAt: true },
    });
    return { items };
  }
  async patchSiteSettings(body: unknown, actor: Actor) {
    const data = record(body, allowedSettings);
    if (!Object.keys(data).length) invalid('No changes');
    const validated = Object.entries(data).map(([key, value]) => {
      if (typeof value !== 'string' || value.length > 200)
        invalid(`Invalid ${key}`);
      return [key, value] as const;
    });
    return this.db.$transaction(async (tx) => {
      for (const [key, value] of validated) {
        const before = await tx.siteSetting.findUnique({ where: { key } });
        await tx.siteSetting.upsert({
          where: { key },
          create: { key, valueJson: value, updatedBy: actor.userId },
          update: { valueJson: value, updatedBy: actor.userId },
        });
        await this.audit(
          tx,
          actor,
          'SITE_SETTING_UPDATE',
          'SITE_SETTING',
          null,
          { key, value: before?.valueJson ?? null },
          { key, value },
        );
      }
      return {
        items: validated.map(([key, value]) => ({ key, valueJson: value })),
      };
    });
  }
}
