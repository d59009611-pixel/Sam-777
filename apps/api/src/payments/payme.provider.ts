import { Injectable } from '@nestjs/common';
import { env, paymentTestMode } from '../config/env';
import { CreatePaymentInput, CreatePaymentResult, PaymentProvider, WebhookEvent } from './payment-provider';
import { assertBasicAuth, notImplemented, toTiyin } from './provider-utils';

/**
 * Payme (Paycom) — ЗАГОТОВКА адаптера. Ключи: PAYME_MERCHANT_ID, PAYME_KEY (тестовый ключ — в кабинете бизнеса Payme).
 * Реализовано: ссылка на checkout (тестовый/боевой домен по PAYMENT_TEST_MODE), проверка Basic-авторизации Merchant API.
 * Не реализовано: JSON-RPC Merchant API (CheckPerformTransaction, CreateTransaction, PerformTransaction,
 * CancelTransaction, CheckTransaction, GetStatement) и формат ответов — сделать по спецификации developer.help.paycom.uz
 * и пройти проверку в песочнице Payme до включения в production.
 */
@Injectable()
export class PaymeProvider implements PaymentProvider {
  readonly name = 'payme';

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const e = env();
    const params = `m=${e.PAYME_MERCHANT_ID};ac.order_id=${input.orderId};a=${toTiyin(input.amount)}`;
    const base = paymentTestMode() ? 'https://checkout.test.paycom.uz' : 'https://checkout.paycom.uz';
    return { externalId: `payme_${input.orderId}`, redirectUrl: `${base}/${Buffer.from(params).toString('base64')}` };
  }

  verifyWebhook(_rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent {
    assertBasicAuth(headers, 'Paycom', env().PAYME_KEY ?? '');
    return notImplemented('Payme', 'обработка JSON-RPC Merchant API');
  }
}
