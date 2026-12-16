import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { page, requireUuid } from '../catalog/catalog.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import {
  PayOsPaymentAdapter,
  SandboxPaymentAdapter,
  type Settlement,
} from './payment-provider';

const ORDER_TTL = 20 * 60_000;
type Provider = 'payos' | 'sandbox';

@Injectable()
export class PaymentsService {
  private readonly payos = new PayOsPaymentAdapter();
  private readonly sandbox = new SandboxPaymentAdapter();
  constructor(private readonly db: PrismaService) {}

  private get provider(): Provider | null {
    const mode = process.env.PAYMENT_MODE;
    return mode === 'payos' || mode === 'sandbox' ? mode : null;
  }

  async packages() {
    const provider = this.provider;
    const items = provider
      ? await this.db.paymentPackage.findMany({
          where: { active: true, sandbox: provider === 'sandbox' },
          select: {
            key: true,
            title: true,
            amount: true,
            fish: true,
            proDays: true,
          },
          orderBy: [{ amount: 'asc' }, { key: 'asc' }],
        })
      : [];
    return { items, provider };
  }

  async start(userId: string, value: unknown, requestKey?: string) {
    const provider = this.provider;
    if (!provider)
      throw new ServiceUnavailableException('Payments are disabled');
    if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(value))
      throw new BadRequestException('Invalid payment package');
    const key = requireUuid(requestKey ?? '').toLowerCase();
    const order = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const existing = await tx.paymentOrder.findUnique({
        where: { userId_requestKey: { userId, requestKey: key } },
      });
      if (existing) {
        if (existing.packageKey !== value || existing.provider !== provider)
          throw new ConflictException('Payment request key already used');
        return existing;
      }
      const pack = await tx.paymentPackage.findFirst({
        where: { key: value, active: true, sandbox: provider === 'sandbox' },
      });
      if (!pack) throw new NotFoundException('Payment package not found');
      if (
        (await tx.paymentOrder.count({
          where: { userId, status: 'PENDING', expiresAt: { gt: new Date() } },
        })) >= 5
      )
        throw new ConflictException('Too many pending orders');
      return tx.paymentOrder.create({
        data: {
          userId,
          packageKey: pack.key,
          requestKey: key,
          provider,
          expiresAt: new Date(Date.now() + ORDER_TTL),
          amount: pack.amount,
          fish: pack.fish,
          proDays: pack.proDays,
        },
      });
    });
    if (
      order.checkoutUrl ||
      order.status !== 'PENDING' ||
      order.expiresAt <= new Date()
    )
      return this.view(order);
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM payment_orders WHERE id = ${order.id}::uuid FOR UPDATE`;
        const current = await tx.paymentOrder.findUniqueOrThrow({
          where: { id: order.id },
        });
        if (
          current.checkoutUrl ||
          current.status !== 'PENDING' ||
          current.expiresAt <= new Date()
        )
          return this.view(current);
        const checkout = await (
          provider === 'payos' ? this.payos : this.sandbox
        ).checkout(order);
        const row = await tx.paymentOrder.update({
          where: { id: order.id },
          data: {
            providerLink: checkout.linkId,
            checkoutUrl: checkout.url,
          },
        });
        return this.view(row);
      },
      { timeout: 12_000 },
    );
  }

  async webhook(value: unknown) {
    if (this.provider !== 'payos') throw new NotFoundException();
    const event = this.payos.verify(value);
    if (event) await this.settle('payos', event);
    return { accepted: true };
  }

  async completeSandbox(userId: string, id: string) {
    if (this.provider !== 'sandbox') throw new NotFoundException();
    const order = await this.db.paymentOrder.findFirst({
      where: { id: requireUuid(id), userId, provider: 'sandbox' },
    });
    if (!order?.providerLink) throw new NotFoundException();
    if (order.expiresAt <= new Date() && order.status !== 'PAID')
      throw new ConflictException('Order expired');
    await this.settle('sandbox', {
      code: order.code,
      amount: order.amount,
      linkId: order.providerLink,
      eventId: id,
    });
    return { accepted: true };
  }

  private async settle(provider: Provider, event: Settlement) {
    await this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM payment_orders WHERE code = ${event.code} AND provider = ${provider} FOR UPDATE`;
      if (!locked.length) return; // Includes PayOS's signed webhook registration sample.
      const order = await tx.paymentOrder.findUniqueOrThrow({
        where: { id: locked[0].id },
      });
      if (order.amount !== event.amount || order.providerLink !== event.linkId)
        throw new ConflictException(
          'Payment amount or link does not match order',
        );
      const inserted = await tx.paymentWebhookEvent.createMany({
        data: { provider, providerEventId: event.eventId, orderId: order.id },
        skipDuplicates: true,
      });
      if (!inserted.count || order.status === 'PAID') return;
      const paidAt = new Date();
      await tx.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'PAID', paidAt, providerLink: event.linkId },
      });
      if (order.proDays) {
        await tx.$executeRaw`UPDATE users SET pro_until =
          GREATEST(COALESCE(pro_until, ${paidAt}), ${paidAt}) + (${order.proDays}::int * INTERVAL '1 day')
          WHERE id = ${order.userId}::uuid`;
      }
      if (order.fish) {
        await tx.fishEntry.create({
          data: {
            userId: order.userId,
            entryType: 'PAYMENT_TOPUP',
            referenceId: order.id,
            delta: order.fish,
          },
        });
        await tx.fishWallet.upsert({
          where: { userId: order.userId },
          create: { userId: order.userId, balance: order.fish },
          update: { balance: { increment: order.fish } },
        });
      }
    });
  }

  private view(row: {
    id: string;
    status: string;
    amount: number;
    fish: number;
    proDays: number;
    expiresAt: Date;
    provider: string;
    checkoutUrl: string | null;
    createdAt: Date;
  }) {
    const { id, amount, fish, proDays, expiresAt, provider, createdAt } = row;
    const status =
      row.status === 'PENDING' && expiresAt <= new Date()
        ? 'EXPIRED'
        : row.status;
    return {
      id,
      status,
      amount,
      fish,
      proDays,
      expiresAt,
      provider,
      createdAt,
      checkoutUrl: status === 'PENDING' ? row.checkoutUrl : null,
    };
  }

  async orders(
    userId: string | undefined,
    query: Record<string, string>,
    requestId: string,
  ) {
    const p = page(
      query,
      userId ? ['cursor', 'limit'] : ['cursor', 'limit', 'status', 'search'],
      userId ? 'my-orders' : 'admin-orders',
    );
    const where: Prisma.PaymentOrderWhereInput = userId ? { userId } : {};
    const { status, search } = query;
    if (status) {
      const now = new Date();
      if (status === 'EXPIRED') {
        where.AND = [
          { OR: [{ status }, { status: 'PENDING', expiresAt: { lte: now } }] },
        ];
      } else if (status === 'PENDING') {
        Object.assign(where, { status, expiresAt: { gt: now } });
      } else if (status === 'PAID' || status === 'CANCELLED') {
        where.status = status;
      } else throw new BadRequestException('Invalid order status');
    }
    if (search) {
      const term = search.trim();
      if (term.length > 120)
        throw new BadRequestException('Invalid order search');
      const code = /^#?\d{1,10}$/.test(term)
        ? Number(term.replace(/^#/, ''))
        : null;
      if (code !== null && code <= 2_147_483_647) where.code = code;
      else if (term) {
        const contains = term.replace(/[\\%_]/g, '\\$&');
        where.OR = [
          { user: { username: { contains, mode: 'insensitive' } } },
          { user: { email: { contains, mode: 'insensitive' } } },
        ];
        if (/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(term))
          where.OR.push({ userId: term }, { id: term });
      }
    }
    if (
      p.cursor &&
      !(await this.db.paymentOrder.findFirst({
        where: { ...where, id: p.cursor },
        select: { id: true },
      }))
    )
      throw new BadRequestException('Invalid order cursor');
    const rows = await this.db.paymentOrder.findMany({
      where,
      include: { user: { select: { username: true, email: true } } },
      take: p.limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, p.limit).map((row) =>
      userId
        ? this.view(row)
        : {
            ...this.view(row),
            userId: row.userId,
            account: row.user,
            code: row.code,
            paidAt: row.paidAt,
            providerLink: row.providerLink,
          },
    );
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

  async ledger(
    userId: string,
    query: Record<string, string>,
    requestId: string,
  ) {
    const p = page(query, ['cursor', 'limit'], 'my-fish-ledger');
    if (
      p.cursor &&
      !(await this.db.fishEntry.findFirst({
        where: { id: p.cursor, userId },
        select: { id: true },
      }))
    )
      throw new BadRequestException('Invalid ledger cursor');
    const [items, user, wallet] = await Promise.all([
      this.db.fishEntry.findMany({
        where: { userId },
        take: p.limit + 1,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
        select: {
          id: true,
          entryType: true,
          referenceId: true,
          delta: true,
          createdAt: true,
        },
      }),
      this.db.user.findUnique({
        where: { id: userId },
        select: { proUntil: true },
      }),
      this.db.fishWallet.findUnique({
        where: { userId },
        select: { balance: true },
      }),
    ]);
    const hasMore = items.length > p.limit;
    return {
      data: {
        items: items.slice(0, p.limit),
        proUntil: user?.proUntil,
        balance: wallet?.balance ?? 0,
      },
      meta: {
        requestId,
        hasMore,
        nextCursor: hasMore ? p.next(items[p.limit - 1].id) : null,
      },
    };
  }
}
