import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { page } from '../catalog/catalog.service';
import { PrismaService } from '../persistence/prisma.service';

function codeFrom(value: unknown) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[A-Z0-9][A-Z0-9-]{3,39}$/.test(code)) throw new BadRequestException();
  return code;
}

@Injectable()
export class RewardCodesService {
  constructor(private readonly db: PrismaService) {}

  async create(actorId: string, input: unknown, requestId: string) {
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new BadRequestException();
    const value = input as Record<string, unknown>;
    const code = codeFrom(value.code);
    const { fish, maxUses } = value;
    if (
      typeof value.expiresAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
        value.expiresAt,
      )
    )
      throw new BadRequestException();
    const expiresAt = new Date(value.expiresAt);
    if (
      typeof fish !== 'number' ||
      !Number.isInteger(fish) ||
      fish < 1 ||
      fish > 100_000 ||
      typeof maxUses !== 'number' ||
      !Number.isInteger(maxUses) ||
      maxUses < 1 ||
      maxUses > 1_000_000 ||
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() <= Date.now()
    )
      throw new BadRequestException();

    return this.db.$transaction(async (tx) => {
      const [reward] = await tx.rewardCode.createManyAndReturn({
        data: { code, fish, maxUses, expiresAt },
        skipDuplicates: true,
      });
      if (!reward)
        throw new ConflictException({
          code: 'REWARD_CODE_EXISTS',
          message: 'Reward code already exists',
        });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'REWARD_CODE_CREATE',
          targetType: 'REWARD_CODE',
          targetId: reward.id,
          requestId,
          afterJson: { fish, maxUses, expiresAt: expiresAt.toISOString() },
        },
      });
      return reward;
    });
  }

  async list(query: Record<string, string>, requestId: string) {
    const p = page(query, ['cursor', 'limit'], 'reward-codes');
    const rows = await this.db.rewardCode.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: p.limit + 1,
      ...(p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, p.limit);
    const hasMore = rows.length > p.limit;
    return {
      data: { items },
      meta: {
        requestId,
        hasMore,
        nextCursor: hasMore ? p.next(items.at(-1)!.id) : null,
      },
    };
  }

  async redeem(userId: string, input: unknown) {
    const code = codeFrom(
      input && typeof input === 'object' && 'code' in input ? input.code : null,
    );
    return this.db.$transaction(async (tx) => {
      const [reward] = await tx.$queryRaw<
        {
          id: string;
          fish: number;
          expiresAt: Date;
          usedCount: number;
          maxUses: number;
        }[]
      >`SELECT id, fish, expires_at AS "expiresAt", used_count AS "usedCount", max_uses AS "maxUses"
        FROM reward_codes WHERE code = ${code} FOR UPDATE`;
      if (!reward)
        throw new NotFoundException({
          code: 'REWARD_CODE_INVALID',
          message: 'Reward code not found',
        });
      const key = { userId, entryType: 'REWARD_CODE', referenceId: reward.id };
      if (
        await tx.fishEntry.findUnique({
          where: { userId_entryType_referenceId: key },
          select: { id: true },
        })
      )
        throw new ConflictException({
          code: 'REWARD_CODE_USED',
          message: 'Reward code already redeemed',
        });
      if (reward.expiresAt.getTime() <= Date.now())
        throw new ConflictException({
          code: 'REWARD_CODE_EXPIRED',
          message: 'Reward code expired',
        });
      if (reward.usedCount >= reward.maxUses)
        throw new ConflictException({
          code: 'REWARD_CODE_EXHAUSTED',
          message: 'Reward code has reached its limit',
        });

      await tx.fishEntry.create({ data: { ...key, delta: reward.fish } });
      await tx.rewardCode.update({
        where: { id: reward.id },
        data: { usedCount: { increment: 1 } },
      });
      const wallet = await tx.fishWallet.upsert({
        where: { userId },
        create: { userId, balance: reward.fish },
        update: { balance: { increment: reward.fish } },
        select: { balance: true },
      });
      return { fish: reward.fish, balance: wallet.balance };
    });
  }
}
