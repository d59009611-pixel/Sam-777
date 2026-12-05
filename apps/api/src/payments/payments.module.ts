import { Global, Module } from '@nestjs/common';
import { PAYMENT_PROVIDERS, PaymentProvider } from './payment-provider';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { StubPaymentProvider } from './stub.provider';
import { PaymeProvider } from './payme.provider';
import { ClickProvider } from './click.provider';
import { UzumProvider } from './uzum.provider';

@Global()
@Module({
  controllers: [PaymentsController],
  providers: [
    StubPaymentProvider, PaymeProvider, ClickProvider, UzumProvider,
    {
      provide: PAYMENT_PROVIDERS,
      useFactory: (...all: PaymentProvider[]) => all,
      inject: [StubPaymentProvider, PaymeProvider, ClickProvider, UzumProvider],
    },
    PaymentsService,
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
