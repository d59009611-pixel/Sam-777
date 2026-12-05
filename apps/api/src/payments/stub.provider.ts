import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { env } from '../config/env';
import { CreatePaymentInput, CreatePaymentResult, PaymentProvider, WebhookEvent } from './payment-provider';

const eventSchema = z.object({
  eventId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  paymentId: z.string().regex(/^stub_[A-Za-z0-9-]{36}$/),
  status: z.enum(['PAID', 'FAILED']),
  amount: z.number().int().min(0),
}).strict();

export const STUB_TOLERANCE_SEC = 300;

export function signStub(secret: string, timestamp: string, rawBody: string | Buffer) {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
}

@Injectable()
export class StubPaymentProvider implements PaymentProvider {
  readonly name = 'stub';

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const externalId = `stub_${randomUUID()}`;
    return { externalId, redirectUrl: `/pay/${externalId}?order=${input.orderNumber}` };
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent {
    const sig = headers['x-stub-signature'];
    const ts = headers['x-stub-timestamp'];
    if (typeof sig !== 'string' || typeof ts !== 'string' || !/^[a-f0-9]{64}$/.test(sig) || !/^\d{10}$/.test(ts)) {
      throw new UnauthorizedException('Некорректная подпись');
    }
    if (Math.abs(Date.now() / 1000 - Number(ts)) > STUB_TOLERANCE_SEC) throw new UnauthorizedException('Устаревшее событие');
    const expected = signStub(env().PAYMENT_WEBHOOK_SECRET, ts, rawBody);
    if (!timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) throw new UnauthorizedException('Некорректная подпись');
    let parsed: unknown;
    try { parsed = JSON.parse(rawBody.toString('utf8')); } catch { throw new BadRequestException('Некорректный JSON'); }
    const r = eventSchema.safeParse(parsed);
    if (!r.success) throw new BadRequestException('Некорректное событие');
    return { eventId: r.data.eventId, externalId: r.data.paymentId, status: r.data.status, amount: r.data.amount };
  }
}
