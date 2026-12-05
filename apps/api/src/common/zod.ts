import { applyDecorators, BadRequestException, PipeTransform } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { ZodTypeAny, z } from 'zod';
import * as zjs from 'zod-to-json-schema';

// Явная упрощённая сигнатура: исходные generic-типы zod-to-json-schema с zod 3.25 приводят к взрыву вывода типов в tsc.
const toJsonSchema = zjs.zodToJsonSchema as unknown as (schema: unknown, opts: Record<string, unknown>) => Record<string, unknown>;

/** Защита от GHSA-mrhx-c7xc-m3w5 (zod < 4.6.6): zod 3 проверяет каждый элемент массива и копит ошибки без предела,
 * поэтому тело 100 КБ из 50 000 неверных элементов съедало ~33 МБ и ~0,2 с CPU на запрос. Длинные массивы и глубокая
 * вложенность отклоняются до вызова zod; самый длинный законный массив — корзина (MAX_CART_LINES). */
export const MAX_ARRAY_ITEMS = 200;
export const MAX_DEPTH = 10;
export const MAX_REPORTED_ISSUES = 20;

export function inputShapeError(value: unknown, depth = 0): string | null {
  if (value === null || typeof value !== 'object') return null;
  if (depth >= MAX_DEPTH) return 'Слишком глубокая вложенность данных';
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_ITEMS) return 'Слишком много элементов в списке';
    for (const v of value) { const e = inputShapeError(v, depth + 1); if (e) return e; }
    return null;
  }
  for (const v of Object.values(value as Record<string, unknown>)) { const e = inputShapeError(v, depth + 1); if (e) return e; }
  return null;
}

export class ZodPipe<T extends ZodTypeAny> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}
  transform(value: unknown): z.infer<T> {
    const shape = inputShapeError(value);
    if (shape) throw new BadRequestException({ message: 'Проверьте введённые данные', errors: [{ path: '', message: shape }] });
    const r = this.schema.safeParse(value ?? {});
    if (!r.success) {
      throw new BadRequestException({
        message: 'Проверьте введённые данные',
        errors: r.error.issues.slice(0, MAX_REPORTED_ISSUES).map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    return r.data;
  }
}

export function jsonSchema(schema: ZodTypeAny): Record<string, unknown> {
  const s = toJsonSchema(schema, { target: 'openApi3', $refStrategy: 'none' });
  delete s.$schema;
  return s;
}
export const ApiZodBody = (schema: ZodTypeAny) => ApiBody({ schema: jsonSchema(schema) as never });
export const ApiZodQuery = (schema: ZodTypeAny) => {
  const js = jsonSchema(schema) as { properties?: Record<string, Record<string, unknown>> };
  return applyDecorators(
    ...Object.entries(js.properties ?? {}).map(([name, s]) => ApiQuery({ name, required: false, schema: s as never })),
  );
};
