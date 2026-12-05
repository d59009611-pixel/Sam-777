import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CheckoutInput, checkoutSchema, idempotencyKeySchema, paginationSchema } from '@sam777/shared';
import { z } from 'zod';
import { env } from '../config/env';
import { AuthUser, CurrentUser, RateLimit } from '../common/decorators';
import { ApiZodBody, ZodPipe } from '../common/zod';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID, уникальный для попытки оформления' })
  @ApiZodBody(checkoutSchema)
  @RateLimit({ name: 'order-user', limit: () => env().RL_ORDER_USER_PER_MIN, windowSec: 60, by: 'user' })
  async create(
    @CurrentUser() user: AuthUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodPipe(checkoutSchema)) dto: CheckoutInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const k = idempotencyKeySchema.safeParse(key);
    if (!k.success) throw new BadRequestException('Требуется заголовок Idempotency-Key');
    const r = await this.orders.create(user.id, dto, k.data);
    res.status(r.replayed ? 200 : 201);
    if (r.replayed) res.setHeader('Idempotent-Replayed', 'true');
    return r.order;
  }

  @Get('my')
  my(@CurrentUser() user: AuthUser, @Query(new ZodPipe(paginationSchema)) q: z.infer<typeof paginationSchema>) {
    return this.orders.my(user.id, q.page, q.limit);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.orders.getOwn(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return (await this.orders.cancelOwn(user.id, id)).order;
  }
}
