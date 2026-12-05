export interface CreatePaymentInput { orderId: string; orderNumber: number; amount: number }
export interface CreatePaymentResult { externalId: string; redirectUrl: string }
export interface WebhookEvent { eventId: string; externalId: string; status: 'PAID' | 'FAILED'; amount: number }

/**
 * Абстракция платёжного провайдера. Реализации: StubPaymentProvider (только тестовый режим),
 * заготовки PaymeProvider / ClickProvider / UzumProvider — каждая проверяет подпись вебхука по своей спецификации.
 */
export interface PaymentProvider {
  readonly name: string;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  /** Бросает исключение, если подпись/время/формат некорректны. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent;
}
export const PAYMENT_PROVIDERS = Symbol('PAYMENT_PROVIDERS');
