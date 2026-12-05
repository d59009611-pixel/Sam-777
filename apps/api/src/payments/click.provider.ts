import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import { env, paymentTestMode } from '../config/env';
import { CreatePaymentInput, CreatePaymentResult, PaymentProvider, WebhookEvent } from './payment-provider';
import { notImplemented, safeEqual } from './provider-utils';

/** Подпись Click SHOP API: md5(click_trans_id + service_id + SECRET_KEY + merchant_trans_id [+ merchant_prepare_id] + amount + action + sign_time). */
export function clickSign(p: Record<string, string>, secret: string): string {
  const prepare = p.action === '1' ? (p.merchant_prepare_id ?? '') : '';
  return createHash('md5')
    .update(`${p.click_trans_id}${p.service_id}${secret}${p.merchant_trans_id}${prepare}${p.amount}${p.action}${p.sign_time}`)
    .digest('hex');
}

/**
 * Click — ЗАГОТОВКА адаптера. Ключи: CLICK_SERVICE_ID, CLICK_MERCHANT_ID, CLICK_SECRET_KEY.
 * Реализовано: ссылка на оплату my.click.uz, проверка подписи sign_string, разбор Complete (action=1) в событие PAID/FAILED.
 * Не реализовано: Prepare (action=0) и формат ответа Click ({click_trans_id, merchant_trans_id, merchant_*_id, error, error_note}) —
 * сделать по docs.click.uz до включения в production. Тестовый режим Click включается в кабинете (тестовый сервис).
 */
@Injectable()
export class ClickProvider implements PaymentProvider {
  readonly name = 'click';

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const e = env();
    const q = new URLSearchParams({
      service_id: e.CLICK_SERVICE_ID ?? '', merchant_id: e.CLICK_MERCHANT_ID ?? '', amount: String(input.amount),
      transaction_param: input.orderId, return_url: `${e.PUBLIC_URL}/orders/${input.orderId}`,
    });
    void paymentTestMode; // у Click один адрес; тестовый режим — отдельный сервис в кабинете
    return { externalId: `click_${input.orderId}`, redirectUrl: `https://my.click.uz/services/pay?${q.toString()}` };
  }

  verifyWebhook(rawBody: Buffer): WebhookEvent {
    const p = Object.fromEntries(new URLSearchParams(rawBody.toString('utf8')));
    const e = env();
    if (!e.CLICK_SECRET_KEY || typeof p.sign_string !== 'string' || !/^[a-f0-9]{32}$/.test(p.sign_string)) throw new UnauthorizedException('Некорректная подпись');
    if (!safeEqual(p.sign_string, clickSign(p, e.CLICK_SECRET_KEY))) throw new UnauthorizedException('Некорректная подпись');
    if (p.service_id !== e.CLICK_SERVICE_ID) throw new UnauthorizedException('Чужой сервис');
    if (!/^\d{1,20}$/.test(p.click_trans_id ?? '') || !/^[0-9a-f-]{36}$/.test(p.merchant_trans_id ?? '')) throw new BadRequestException('Некорректное событие');
    const amount = Number(p.amount);
    if (!Number.isFinite(amount) || amount < 0) throw new BadRequestException('Некорректная сумма');
    if (p.action !== '1') return notImplemented('Click', 'Prepare (action=0)');
    return { eventId: `click_${p.click_trans_id}`, externalId: `click_${p.merchant_trans_id}`, status: p.error === '0' ? 'PAID' : 'FAILED', amount: Math.round(amount) };
  }
}
