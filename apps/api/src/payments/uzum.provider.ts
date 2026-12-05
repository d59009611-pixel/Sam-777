import { Injectable } from '@nestjs/common';
import { env } from '../config/env';
import { CreatePaymentInput, CreatePaymentResult, PaymentProvider, WebhookEvent } from './payment-provider';
import { assertBasicAuth, notImplemented } from './provider-utils';

/**
 * Uzum Bank (Merchant API) — ЗАГОТОВКА адаптера. Ключи: UZUM_SERVICE_ID, UZUM_LOGIN, UZUM_PASSWORD.
 * Реализовано: проверка Basic-авторизации входящих запросов.
 * Не реализовано: регистрация оплаты и запросы check / create / confirm / reverse / status с ответами по спецификации
 * Uzum Bank (суммы в тийинах, см. toTiyin) — сделать при подключении и проверить на тестовом стенде Uzum.
 */
@Injectable()
export class UzumProvider implements PaymentProvider {
  readonly name = 'uzum';

  async createPayment(_input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return notImplemented('Uzum', 'создание оплаты');
  }

  verifyWebhook(_rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent {
    const e = env();
    assertBasicAuth(headers, e.UZUM_LOGIN ?? '', e.UZUM_PASSWORD ?? '');
    return notImplemented('Uzum', 'обработка Merchant API');
  }
}
