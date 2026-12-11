import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { readConfig } from '../config/env';

export function retryableTransactionError(cause: unknown): boolean {
  const object = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object';
  if (!object(cause)) return false;
  if (cause.code === 'P2034') return true;
  if (cause.code !== 'P2010' || !object(cause.meta)) return false;
  const adapter = cause.meta.driverAdapterError;
  if (!object(adapter) || !object(adapter.cause)) return false;
  return ['40001', '40P01'].includes(String(adapter.cause.originalCode));
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnApplicationShutdown
{
  constructor() {
    const adapter = new PrismaPg({
      connectionString: readConfig().databaseUrl,
    });
    super({ adapter });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
