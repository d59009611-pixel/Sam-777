import { BadRequestException, ForbiddenException, ServiceUnavailableException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { env, paymentTestMode } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { logger } from '../common/logger';
import { PAYMENT_PROVIDERS, PaymentProvider } from './payment-provider';
import { signStub } from './stub.provider';

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService, @Inject(PAYMENT_PROVIDERS) private readonly providers: PaymentProvider[]) {}

  provider(name: string = env().PAYMENT_PROVIDER): PaymentProvider {
    const p = this.providers.find((x) => x.name === name);
    // принимается только выбранный PAYMENT_PROVIDER; заглушка — только в тестовом режиме (в production по умолчанию выключен)
    if (!p || p.name !== env().PAYMENT_PROVIDER || (p.name === 'stub' && !paymentTestMode())) throw new NotFoundException('Неизвестный провайдер');
    return p;
  }

  publicConfig() {
    return { online: this.onlineAvailable(), testMode: paymentTestMode() };
  }

  /** Можно ли сейчас принять онлайн-оплату: боевой провайдер выбран или включён тестовый режим. */
  onlineAvailable(): boolean {
    return env().PAYMENT_PROVIDER !== 'stub' || paymentTestMode();
  }

  async createForOrder(order: { id: string; number: number; total: number }) {
    if (!this.onlineAvailable()) throw new ServiceUnavailableException('Онлайн-оплата временно недоступна');
    const provider = this.provider();
    const r = await provider.createPayment({ orderId: order.id, orderNumber: order.number, amount: order.total });
    await this.prisma.payment.create({ data: { orderId: order.id, provider: provider.name, externalId: r.externalId, amount: order.total, status: 'PENDING' } });
    return { redirectUrl: r.redirectUrl };
  }

  /** Вебхук: подпись → идемпотентность по eventId → сверка суммы → смена статуса только из PENDING. */
  async handleWebhook(providerName: string, rawBody: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    if (!/^[a-z]{2,20}$/.test(providerName)) throw new NotFoundException('Неизвестный провайдер');
    const provider = this.provider(providerName);
    if (!rawBody) throw new BadRequestException('Пустое тело');
    const ev = provider.verifyWebhook(rawBody, headers);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.paymentEvent.create({ data: { provider: provider.name, eventId: ev.eventId, externalId: ev.externalId, status: ev.status } });
        const payment = await tx.payment.findUnique({ where: { externalId: ev.externalId } });
        if (!payment || payment.provider !== provider.name) throw new NotFoundException('Платёж не найден');
        if (payment.amount !== ev.amount) {
          logger.warn({ paymentId: payment.id }, 'payment amount mismatch');
          throw new BadRequestException('Сумма не совпадает');
        }
        if (payment.status !== 'PENDING') return { status: 'ignored' };
        await tx.payment.update({ where: { id: payment.id }, data: { status: ev.status } });
        await tx.order.update({ where: { id: payment.orderId }, data: { paymentStatus: ev.status } });
        return { status: 'processed' };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { status: 'duplicate' };
      throw e;
    }
  }

  /** Только для заглушки: имитирует успешную оплату владельцем заказа (только в тестовом режиме: PAYMENT_TEST_MODE, в production по умолчанию выключен). */
  async completeStub(userId: string, externalId: string) {
    if (!paymentTestMode() || !env().PAYMENT_STUB_UI || env().PAYMENT_PROVIDER !== 'stub') throw new ForbiddenException('Недоступно');
    const payment = await this.prisma.payment.findUnique({ where: { externalId }, include: { order: true } });
    if (!payment || payment.order.userId !== userId) throw new NotFoundException('Платёж не найден');
    const body = Buffer.from(JSON.stringify({ eventId: `evt_${randomUUID()}`, paymentId: externalId, status: 'PAID', amount: payment.amount }));
    const ts = String(Math.floor(Date.now() / 1000));
    return this.handleWebhook('stub', body, { 'x-stub-timestamp': ts, 'x-stub-signature': signStub(env().PAYMENT_WEBHOOK_SECRET, ts, body) });
  }
}
