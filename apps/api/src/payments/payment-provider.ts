import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';

export type Settlement = {
  code: number;
  amount: number;
  linkId: string;
  eventId: string;
};
type Checkout = { url: string; linkId: string };
type Order = { code: number; amount: number; expiresAt: Date; id: string };

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export class SandboxPaymentAdapter {
  async checkout(order: Order): Promise<Checkout> {
    return { linkId: order.id, url: `/cat-house/payments?sandbox=${order.id}` };
  }
}

export class PayOsPaymentAdapter {
  private readonly endpoint =
    'https://api-merchant.payos.vn/v2/payment-requests';

  private get config() {
    const { PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY, WEB_ORIGIN } =
      process.env;
    if (
      !PAYOS_CLIENT_ID ||
      !PAYOS_API_KEY ||
      !PAYOS_CHECKSUM_KEY ||
      !WEB_ORIGIN?.startsWith('https://')
    )
      throw new ServiceUnavailableException('PayOS is not configured');
    return {
      client: PAYOS_CLIENT_ID,
      api: PAYOS_API_KEY,
      key: PAYOS_CHECKSUM_KEY,
      origin: new URL(WEB_ORIGIN).origin,
    };
  }

  private sign(data: Record<string, unknown>) {
    const serialized = Object.keys(data)
      .sort()
      .map((key) => {
        const value = data[key];
        return `${key}=${value == null || value === 'null' || value === 'undefined' ? '' : String(value)}`;
      })
      .join('&');
    return createHmac('sha256', this.config.key).update(serialized).digest();
  }

  async checkout(order: Order): Promise<Checkout> {
    const config = this.config;
    const returnUrl = `${config.origin}/cat-house/payments`;
    const request = {
      amount: order.amount,
      cancelUrl: returnUrl,
      description: `KEYCAT ${order.code}`,
      orderCode: order.code,
      returnUrl,
    };
    const headers = {
      'x-client-id': config.client,
      'x-api-key': config.api,
      'Content-Type': 'application/json',
    };
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({
        ...request,
        signature: this.sign(request).toString('hex'),
        expiredAt: Math.floor(order.expiresAt.getTime() / 1000),
      }),
    });
    const payload = object(await response.json());
    const data = object(payload.data);
    if (
      !response.ok ||
      payload.code !== '00' ||
      typeof data.checkoutUrl !== 'string' ||
      typeof data.paymentLinkId !== 'string' ||
      data.orderCode !== order.code ||
      data.amount !== order.amount
    )
      throw new BadGatewayException('PayOS could not create the checkout');
    const url = new URL(data.checkoutUrl);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'pay.payos.vn' ||
      url.username ||
      url.password
    )
      throw new BadGatewayException(
        'PayOS returned an unexpected checkout URL',
      );
    return { url: url.href, linkId: data.paymentLinkId };
  }

  verify(body: unknown): Settlement | null {
    const payload = object(body);
    const data = object(payload.data);
    const invalid = () =>
      new BadRequestException({
        code: 'INVALID_PAYMENT_EVENT',
        message: 'Invalid webhook signature or data',
      });
    if (
      typeof payload.signature !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(payload.signature) ||
      Object.values(data).some(
        (value) =>
          value !== null &&
          !['string', 'number', 'boolean'].includes(typeof value),
      ) ||
      !timingSafeEqual(Buffer.from(payload.signature, 'hex'), this.sign(data))
    )
      throw invalid();
    if (data.code !== '00') return null;
    if (
      data.currency !== 'VND' ||
      typeof data.orderCode !== 'number' ||
      !Number.isSafeInteger(data.orderCode) ||
      typeof data.amount !== 'number' ||
      !Number.isSafeInteger(data.amount) ||
      data.amount <= 0 ||
      typeof data.paymentLinkId !== 'string' ||
      !data.paymentLinkId ||
      data.paymentLinkId.length > 100 ||
      typeof data.reference !== 'string' ||
      !data.reference ||
      data.reference.length > 128
    )
      throw invalid();
    return {
      code: data.orderCode,
      amount: data.amount,
      linkId: data.paymentLinkId,
      eventId: data.reference,
    };
  }
}
