import { Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Для витрины: доступна ли онлайн-оплата и включён ли тестовый режим (без ключей и деталей). */
  @Public()
  @Get('config')
  config() {
    return this.payments.publicConfig();
  }

  @Public()
  @Post('webhook/:provider')
  @HttpCode(200)
  webhook(@Param('provider') provider: string, @Req() req: Request & { rawBody?: Buffer }) {
    return this.payments.handleWebhook(provider, req.rawBody, req.headers);
  }

  @Post('stub/:externalId/complete')
  @HttpCode(200)
  @ApiBearerAuth()
  completeStub(@Param('externalId') externalId: string, @CurrentUser() user: AuthUser) {
    if (!/^stub_[A-Za-z0-9-]{36}$/.test(externalId)) return { status: 'ignored' };
    return this.payments.completeStub(user.id, externalId);
  }
}
