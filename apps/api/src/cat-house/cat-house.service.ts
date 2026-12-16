import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { requireMediaAssets } from '../media/media-paths';
import { activityDayKey } from '../persistence/activity-day';
import { PrismaService } from '../persistence/prisma.service';
import {
  DEFAULT_SHOP_ITEMS,
  validateShopConfig,
  type ShopCategory,
} from './shop-catalog';

const firstLessonPassReward = 10;
const KEY_PATTERN = /^[a-z0-9][a-z0-9-]{1,39}$/;

export async function recordLessonFish(
  tx: Prisma.TransactionClient,
  userId: string,
  lessonId: string,
  attemptId: string,
) {
  const { count } = await tx.fishEntry.createMany({
    data: { userId, lessonId, attemptId, delta: firstLessonPassReward, entryType: 'LESSON_PASS', referenceId: lessonId },
    skipDuplicates: true,
  });
  if (count === 0) return 0;
  await tx.fishWallet.upsert({
    where: { userId },
    create: { userId, balance: firstLessonPassReward },
    update: { balance: { increment: firstLessonPassReward } },
  });
  return firstLessonPassReward;
}

export { activityDayKey } from '../persistence/activity-day';

export async function recordRaceFish(tx: Prisma.TransactionClient, userId: string, now: Date) {
  const delta = 2;
  const { count } = await tx.fishEntry.createMany({
    data: { userId, delta, entryType: 'DUEL_COMPLETION', referenceId: activityDayKey(now) },
    skipDuplicates: true,
  });
  if (count) {
    await tx.fishWallet.upsert({
      where: { userId }, create: { userId, balance: delta }, update: { balance: { increment: delta } },
    });
  }
  return count ? delta : 0;
}

export async function recordDailyFish(tx: Prisma.TransactionClient, userId: string, now: Date) {
  const yesterday = activityDayKey(new Date(now.getTime() - 86_400_000));
  const previous = await tx.fishEntry.findUnique({
    where: { userId_entryType_referenceId: { userId, entryType: 'DAILY_STREAK', referenceId: yesterday } },
    select: { delta: true },
  });
  const delta = Math.min(7, (previous?.delta ?? 1) + 1);
  const { count } = await tx.fishEntry.createMany({
    data: { userId, delta, entryType: 'DAILY_STREAK', referenceId: activityDayKey(now) },
    skipDuplicates: true,
  });
  if (count) {
    await tx.fishWallet.upsert({
      where: { userId }, create: { userId, balance: delta }, update: { balance: { increment: delta } },
    });
  }
  return count ? delta : 0;
}

export async function recordSpeedRecordFish(
  tx: Prisma.TransactionClient,
  userId: string,
  comparisonGroup: string,
  wpm: number,
  now: Date,
) {
  const [{ best }] = await tx.$queryRaw<{ best: number | null }[]>`
    SELECT max(result.effective_wpm)::float8 AS best
    FROM practice_results result JOIN practice_attempts attempt ON attempt.id = result.attempt_id
    WHERE attempt.user_id = ${userId}::uuid AND attempt.mode IN ('SPEED_TIME', 'SPEED_WORDS')
      AND result.verified AND result.eligible_for_ranking
      AND result.metric_json->>'comparisonGroup' = ${comparisonGroup}`;
  // Establish a baseline first. Pay at most once per day when a record improves.
  if (best === null || wpm <= best) return 0;
  const delta = 3;
  const { count } = await tx.fishEntry.createMany({
    data: { userId, delta, entryType: 'SPEED_RECORD', referenceId: activityDayKey(now) },
    skipDuplicates: true,
  });
  if (count) {
    await tx.fishWallet.upsert({ where: { userId }, create: { userId, balance: delta },
      update: { balance: { increment: delta } } });
  }
  return count ? delta : 0;
}

async function ensureDefaultShopItems(tx: Prisma.TransactionClient) {
  const count = await tx.shopItem.count();
  if (count > 0) return;
  await tx.shopItem.createMany({
    data: DEFAULT_SHOP_ITEMS.map((item) => ({
      key: item.key,
      category: item.category,
      name: item.name,
      description: item.description,
      price: item.price,
      active: true,
      sortOrder: item.sortOrder,
      configJson: item.configJson as Prisma.InputJsonValue,
    })),
    skipDuplicates: true,
  });
}

function readPrefs(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? { ...(raw as Record<string, unknown>) }
    : {};
}

async function collection(tx: Prisma.TransactionClient, userId: string) {
  await ensureDefaultShopItems(tx);
  const [user, wallet, settings, purchases, dbItems, scoreAgg] =
    await Promise.all([
      tx.user.findUnique({
        where: { id: userId },
        select: { avatarUrl: true, proUntil: true, onlineStreak: true },
      }),
      tx.fishWallet.findUnique({
        where: { userId },
        select: { balance: true },
      }),
      tx.userSettings.findUnique({
        where: { userId },
        select: { prefsJson: true, themeKey: true },
      }),
      tx.fishEntry.findMany({
        where: { userId, avatarKey: { not: null } },
        select: { avatarKey: true },
      }),
      tx.shopItem.findMany({
        where: { active: true },
        orderBy: [
          { category: 'asc' },
          { sortOrder: 'asc' },
          { createdAt: 'asc' },
        ],
      }),
      tx.lessonProgress.aggregate({
        where: {
          userId,
          lesson: {
            status: 'PUBLISHED',
            isActive: true,
            course: { status: 'PUBLISHED' },
          },
        },
        _sum: { bestScore: true, bestStars: true },
      }),
    ]);
  if (!user) throw new NotFoundException();

  const owned = new Set(purchases.map((entry) => entry.avatarKey));
  const proActive = user.proUntil !== null && user.proUntil > new Date();
  const prefs = readPrefs(settings?.prefsJson);

  const items = dbItems.map((item) => ({
    id: item.id,
    key: item.key,
    category: item.category as ShopCategory,
    name: item.name,
    description: item.description ?? '',
    price: item.price,
    config: readPrefs(item.configJson),
    owned: item.price === 0 || owned.has(item.key),
    proLocked: item.requiresPro && !proActive && !owned.has(item.key),
  }));

  const avatars = items
    .filter((item) => item.category === 'AVATAR')
    .map((item) => ({
      key: item.key,
      name: item.name,
      url: typeof item.config.imageUrl === 'string' ? item.config.imageUrl : '',
      price: item.price,
      owned: item.owned,
    }));

  const avatarUrl = user.avatarUrl ?? '';
  const equippedAvatar =
    avatars.find((a) => a.url === avatarUrl)?.key ?? 'default';

  return {
    balance: wallet?.balance ?? 0,
    totalScore: scoreAgg._sum.bestScore ?? 0,
    totalStars: scoreAgg._sum.bestStars ?? 0,
    onlineStreak: user.onlineStreak,
    avatarUrl,
    avatars,
    items,
    equipped: {
      avatarKey: equippedAvatar,
      tappoKey:
        typeof prefs.equippedTappoKey === 'string'
          ? prefs.equippedTappoKey
          : 'tappo-mochi',
      pawsKey:
        typeof prefs.equippedPawsKey === 'string'
          ? prefs.equippedPawsKey
          : 'paws-mochi',
      themeKey:
        typeof prefs.equippedThemeKey === 'string'
          ? prefs.equippedThemeKey
          : settings?.themeKey === 'dark'
            ? 'theme-nightsky'
            : 'theme-daylight',
    },
  };
}

type AdminActor = { userId: string; requestId: string };

@Injectable()
export class CatHouseService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  getCollection(userId: string) {
    return this.prisma.$transaction((tx) => collection(tx, userId), {
      isolationLevel: 'RepeatableRead',
    });
  }

  redeem(userId: string, key: string) {
    return this.redeemItem(userId, key, 'AVATAR');
  }

  async redeemItem(userId: string, key: string, expectedCategory?: ShopCategory) {
    return this.prisma.$transaction(async (tx) => {
      await ensureDefaultShopItems(tx);
      const item = await tx.shopItem.findFirst({
        where: {
          key,
          active: true,
          ...(expectedCategory ? { category: expectedCategory } : {}),
        },
      });
      if (!item || item.price <= 0) {
        throw new NotFoundException({
          code: expectedCategory === 'AVATAR' ? 'AVATAR_NOT_FOUND' : 'ITEM_NOT_FOUND',
          message: 'Item not found',
        });
      }

      const [wallet] = await tx.$queryRaw<{ balance: number }[]>`
        SELECT balance FROM fish_wallets WHERE user_id = ${userId}::uuid FOR UPDATE
      `;
      const purchase = await tx.fishEntry.findUnique({
        where: { userId_avatarKey: { userId, avatarKey: item.key } },
        select: { id: true },
      });
      if (purchase) return collection(tx, userId);
      if (item.requiresPro) {
        const user = await tx.user.findUnique({ where: { id: userId }, select: { proUntil: true } });
        if (!user?.proUntil || user.proUntil <= new Date())
          throw new ForbiddenException({ code: 'PRO_REQUIRED', message: 'KeyCat Pro is required to unlock this item' });
      }

      if (!wallet || wallet.balance < item.price) {
        throw new BadRequestException({
          code: 'FISH_INSUFFICIENT',
          message: 'Insufficient fish',
        });
      }

      await tx.fishWallet.update({
        where: { userId },
        data: { balance: { decrement: item.price } },
      });
      await tx.fishEntry.create({
        data: { userId, avatarKey: item.key, delta: -item.price, entryType: 'SHOP_REDEEM', referenceId: item.key },
      });
      return collection(tx, userId);
    });
  }

  async equipItem(userId: string, body: unknown) {
    const input = readPrefs(body);
    const key = typeof input.key === 'string' ? input.key.trim() : '';
    const category = input.category as ShopCategory;
    if (
      !key ||
      !['AVATAR', 'TAPPO', 'PAWS', 'THEME'].includes(category)
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid category or item key',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await ensureDefaultShopItems(tx);
      const item = await tx.shopItem.findFirst({
        where: { key, category, active: true },
      });
      if (!item) {
        throw new NotFoundException({
          code: 'ITEM_NOT_FOUND',
          message: 'Item not found',
        });
      }
      if (item.price > 0) {
        const owned = await tx.fishEntry.findUnique({
          where: { userId_avatarKey: { userId, avatarKey: item.key } },
          select: { id: true },
        });
        if (!owned) {
          throw new BadRequestException({
            code: 'ITEM_NOT_OWNED',
            message: 'You must unlock this item first',
          });
        }
      }

      const config = readPrefs(item.configJson);
      if (category === 'AVATAR') {
        const imageUrl =
          typeof config.imageUrl === 'string' ? config.imageUrl : '';
        await requireMediaAssets(tx, [imageUrl]);
        await tx.user.update({
          where: { id: userId },
          data: { avatarUrl: imageUrl || null },
        });
      } else {
        const current = await tx.userSettings.findUnique({
          where: { userId },
          select: { prefsJson: true, themeKey: true },
        });
        const nextPrefs = readPrefs(current?.prefsJson);
        if (category === 'TAPPO') nextPrefs.equippedTappoKey = item.key;
        if (category === 'PAWS') nextPrefs.equippedPawsKey = item.key;
        if (category === 'THEME') nextPrefs.equippedThemeKey = item.key;

        const nextThemeMode =
          category === 'THEME'
            ? config.mode === 'dark'
              ? 'dark'
              : 'light'
            : undefined;

        await tx.userSettings.upsert({
          where: { userId },
          create: {
            userId,
            themeKey: nextThemeMode ?? 'light',
            prefsJson: nextPrefs as Prisma.InputJsonValue,
          },
          update: {
            ...(nextThemeMode ? { themeKey: nextThemeMode } : {}),
            prefsJson: nextPrefs as Prisma.InputJsonValue,
          },
        });
      }

      return collection(tx, userId);
    });
  }

  /* ---------------- ADMIN SHOP ITEM MANAGEMENT ---------------- */

  async listAdminItems(query: Record<string, string | undefined>) {
    return this.prisma.$transaction(async (tx) => {
      await ensureDefaultShopItems(tx);
      const category = query.category as ShopCategory | undefined;
      const where: Prisma.ShopItemWhereInput = {};
      if (
        category &&
        ['AVATAR', 'TAPPO', 'PAWS', 'THEME'].includes(category)
      ) {
        where.category = category;
      }
      const rows = await tx.shopItem.findMany({
        where,
        orderBy: [
          { category: 'asc' },
          { sortOrder: 'asc' },
          { createdAt: 'desc' },
        ],
      });
      return rows.map((row) => ({
        id: row.id,
        key: row.key,
        category: row.category,
        name: row.name,
        description: row.description ?? '',
        price: row.price,
        active: row.active,
        requiresPro: row.requiresPro,
        sortOrder: row.sortOrder,
        config: readPrefs(row.configJson),
        updatedAt: row.updatedAt.toISOString(),
      }));
    });
  }

  async createAdminItem(rawBody: unknown, actor: AdminActor) {
    const body = readPrefs(rawBody);
    const category = body.category as ShopCategory;
    if (!['AVATAR', 'TAPPO', 'PAWS', 'THEME'].includes(category)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Category must be AVATAR, TAPPO, PAWS, or THEME',
      });
    }
    const key = typeof body.key === 'string' ? body.key.trim().toLowerCase() : '';
    if (!KEY_PATTERN.test(key)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Key must be 2–40 lowercase letters, digits, or hyphens',
      });
    }
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 120) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Name must be 2–120 characters',
      });
    }
    const description =
      typeof body.description === 'string'
        ? body.description.trim().slice(0, 400)
        : '';
    const price = Number(body.price ?? 0);
    if (!Number.isInteger(price) || price < 0 || price > 100000) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Price must be an integer between 0 and 100000',
      });
    }
    const sortOrder = Number.isInteger(Number(body.sortOrder))
      ? Number(body.sortOrder)
      : 50;
    const active = body.active !== false;
    const requiresPro = body.requiresPro === true;
    if (requiresPro && !price)
      throw new BadRequestException('Pro items must have a price in Fish');
    const config = validateShopConfig(category, body.config);

    return this.prisma.$transaction(async (tx) => {
      await ensureDefaultShopItems(tx);
      const existing = await tx.shopItem.findUnique({ where: { key } });
      if (existing) {
        throw new ConflictException({
          code: 'DUPLICATE_KEY',
          message: 'Shop item key already exists',
        });
      }
      await requireMediaAssets(tx, Object.values(config));
      const created = await tx.shopItem.create({
        data: {
          key,
          category,
          name,
          description: description || null,
          price,
          active,
          requiresPro,
          sortOrder,
          configJson: config as Prisma.InputJsonValue,
        },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId: actor.userId,
          action: 'SHOP_ITEM_CREATE',
          targetType: 'SHOP_ITEM',
          targetId: created.id,
          afterJson: {
            key: created.key,
            category: created.category,
            name: created.name,
            price: created.price,
            active: created.active,
          },
          requestId: actor.requestId,
        },
      });
      return {
        id: created.id,
        key: created.key,
        category: created.category,
        name: created.name,
        description: created.description ?? '',
        price: created.price,
        active: created.active,
        requiresPro: created.requiresPro,
        sortOrder: created.sortOrder,
        config: readPrefs(created.configJson),
        updatedAt: created.updatedAt.toISOString(),
      };
    });
  }

  async updateAdminItem(id: string, rawBody: unknown, actor: AdminActor) {
    const body = readPrefs(rawBody);
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.shopItem.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({
          code: 'ITEM_NOT_FOUND',
          message: 'Shop item not found',
        });
      }
      const category = existing.category as ShopCategory;
      const data: Prisma.ShopItemUpdateInput = {};

      if (body.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (name.length < 2 || name.length > 120) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: 'Name must be 2–120 characters',
          });
        }
        data.name = name;
      }
      if (body.description !== undefined) {
        data.description =
          typeof body.description === 'string'
            ? body.description.trim().slice(0, 400) || null
            : null;
      }
      if (body.price !== undefined) {
        const price = Number(body.price);
        if (!Number.isInteger(price) || price < 0 || price > 100000) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: 'Price must be an integer between 0 and 100000',
          });
        }
        data.price = price;
      }
      if (body.active !== undefined) {
        data.active = Boolean(body.active);
      }
      if (body.requiresPro !== undefined) {
        if (typeof body.requiresPro !== 'boolean') throw new BadRequestException('requiresPro must be a boolean');
        data.requiresPro = body.requiresPro;
      }
      if ((data.requiresPro ?? existing.requiresPro) && (data.price ?? existing.price) === 0)
        throw new BadRequestException('Pro items must have a price in Fish');
      if (body.sortOrder !== undefined && Number.isInteger(Number(body.sortOrder))) {
        data.sortOrder = Number(body.sortOrder);
      }
      if (body.config !== undefined) {
        const config = validateShopConfig(category, body.config);
        await requireMediaAssets(tx, Object.values(config));
        data.configJson = config as Prisma.InputJsonValue;
      }

      const updated = await tx.shopItem.update({
        where: { id },
        data,
      });
      await tx.adminAuditLog.create({
        data: {
          actorId: actor.userId,
          action: 'SHOP_ITEM_UPDATE',
          targetType: 'SHOP_ITEM',
          targetId: updated.id,
          beforeJson: {
            name: existing.name,
            price: existing.price,
            active: existing.active,
          },
          afterJson: {
            name: updated.name,
            price: updated.price,
            active: updated.active,
          },
          requestId: actor.requestId,
        },
      });

      return {
        id: updated.id,
        key: updated.key,
        category: updated.category,
        name: updated.name,
        description: updated.description ?? '',
        price: updated.price,
        active: updated.active,
        requiresPro: updated.requiresPro,
        sortOrder: updated.sortOrder,
        config: readPrefs(updated.configJson),
        updatedAt: updated.updatedAt.toISOString(),
      };
    });
  }
}
