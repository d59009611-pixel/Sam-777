import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ProductQuery, productQuerySchema, quoteSchema } from '@sam777/shared';
import { z } from 'zod';
import { Public } from '../common/decorators';
import { ApiZodBody, ApiZodQuery, ZodPipe } from '../common/zod';
import { CatalogService } from './catalog.service';

@ApiTags('catalog')
@Public()
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('categories')
  categories() { return this.catalog.categories(); }

  @Get('products')
  @ApiZodQuery(productQuerySchema)
  products(@Query(new ZodPipe(productQuerySchema)) q: ProductQuery) { return this.catalog.products(q); }

  @Get('products/:id')
  product(@Param('id', new ParseIntPipe({ errorHttpStatusCode: 400 })) id: number) { return this.catalog.product(id); }

  @Post('cart/quote')
  @HttpCode(200)
  @ApiZodBody(quoteSchema)
  quote(@Body(new ZodPipe(quoteSchema)) dto: z.infer<typeof quoteSchema>) { return this.catalog.quote(dto.items); }
}
