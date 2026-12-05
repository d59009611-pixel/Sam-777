import { z } from 'zod';
import {
  MAX_CART_LINES, MAX_DISCOUNT_PERCENT, MAX_QTY_PER_LINE, ORDER_STATUSES, PAGE_LIMIT_MAX,
  PAYMENT_METHODS, PRODUCT_BADGES, PRODUCT_STATUSES, SORTS,
} from './constants';

/* Все объектные схемы — .strict(): неизвестные поля отклоняются (whitelist, защита от mass assignment
   и prototype pollution). Регулярные выражения — линейные, без вложенных квантификаторов (ReDoS). */

export const MSG = {
  phone: 'Введите номер в формате +998 XX XXX XX XX',
  phoneOk: 'Номер указан верно',
  passwordShort: 'Не менее 8 символов',
  passwordLong: 'Не более 128 символов',
  passwordWeak: 'Слишком простой пароль',
  passwordMismatch: 'Пароли не совпадают. Попробуйте ещё раз.',
  name: 'Укажите имя и фамилию',
  required: 'Обязательное поле',
  invalidChars: 'Недопустимые символы',
} as const;

const COMMON_PASSWORDS = new Set([
  '12345678', '123456789', '1234567890', 'password', 'password1', 'qwertyui', 'qwerty123', '11111111',
  '00000000', '87654321', 'iloveyou', 'sam777777', 'admin123', 'admin1234', 'parol123', '1q2w3e4r', 'qwerty12',
  'abcd1234', 'aa123456', 'password123',
]);

export const phoneSchema = z
  .string({ required_error: MSG.phone })
  .max(32, MSG.phone)
  .transform((v) => v.replace(/[\s\-()]/g, ''))
  .refine((v) => /^\+998\d{9}$/.test(v), MSG.phone);

export const passwordSchema = z
  .string({ required_error: MSG.required })
  .min(8, MSG.passwordShort)
  .max(128, MSG.passwordLong)
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), MSG.passwordWeak);

const SAFE_TEXT = /^[^<>\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F`]*$/;
export const safeText = (min: number, max: number) =>
  z.string().trim().min(min, min > 0 ? MSG.required : undefined).max(max).regex(SAFE_TEXT, MSG.invalidChars);

export const personNameSchema = z
  .string({ required_error: MSG.name })
  .trim()
  .min(2, MSG.name)
  .max(60, MSG.name)
  .regex(/^[\p{L}][\p{L} '’.\-]*$/u, MSG.name);

export const productNameSchema = z
  .string()
  .trim()
  .min(2, MSG.required)
  .max(120)
  .regex(/^[\p{L}\p{N} .,:;!?()«»"'’+\-—–·/%№&]+$/u, MSG.invalidChars);

export const registerSchema = z
  .object({
    name: personNameSchema,
    phone: phoneSchema,
    password: passwordSchema,
    passwordConfirm: z.string().max(128),
  })
  .strict()
  .refine((d) => d.password === d.passwordConfirm, { path: ['passwordConfirm'], message: MSG.passwordMismatch });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z
  .object({ phone: phoneSchema, password: z.string().min(1, MSG.required).max(128) })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

export const intId = z.coerce.number().int().positive().max(2_147_483_647);
export const quantitySchema = z
  .number({ invalid_type_error: 'Количество должно быть числом' })
  .int('Количество должно быть целым')
  .min(1, 'Минимум 1')
  .max(MAX_QTY_PER_LINE, `Максимум ${MAX_QTY_PER_LINE}`);

export const cartItemSchema = z.object({ productId: z.number().int().positive().max(2_147_483_647), quantity: quantitySchema }).strict();
export const cartItemsSchema = z
  .array(cartItemSchema)
  .min(1, 'Корзина пуста')
  .max(MAX_CART_LINES)
  .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, 'Повторяющиеся товары');

export const quoteSchema = z.object({ items: cartItemsSchema }).strict();

export const checkoutSchema = z
  .object({
    items: cartItemsSchema,
    customerName: personNameSchema,
    phone: phoneSchema,
    city: safeText(2, 60),
    address: safeText(5, 200),
    comment: safeText(0, 500).optional().default(''),
    paymentMethod: z.enum(PAYMENT_METHODS),
  })
  .strict();
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9-]{16,64}$/, 'Некорректный Idempotency-Key');

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(PAGE_LIMIT_MAX).default(20),
});

export const productQuerySchema = paginationSchema
  .extend({
    q: z.string().trim().max(100).optional(),
    category: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
    minPrice: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
    maxPrice: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
    sort: z.enum(SORTS).default('popular'),
    badge: z.enum(PRODUCT_BADGES).optional(),
    ids: z
      .string()
      .regex(/^\d{1,10}(,\d{1,10}){0,49}$/)
      .optional(),
  })
  .strict();
export type ProductQuery = z.infer<typeof productQuerySchema>;

export const skuSchema = z.string().trim().regex(/^SAM-\d{3,6}$/, 'Формат артикула: SAM-001');

/** ИКПУ (MXIK) — ровно 17 цифр, справочник tasnif.soliq.uz. */
export const ikpuSchema = z.string().trim().regex(/^\d{17}$/, 'ИКПУ — ровно 17 цифр (tasnif.soliq.uz)');
/** Код упаковки (единицы измерения) из справочника tasnif.soliq.uz — только цифры. */
export const packageCodeSchema = z.string().trim().regex(/^\d{1,20}$/, 'Код упаковки — только цифры, до 20');

export const productCreateSchema = z
  .object({
    name: productNameSchema,
    sku: skuSchema.optional(),
    categoryId: z.number().int().positive(),
    status: z.enum(PRODUCT_STATUSES).default('DRAFT'),
    badge: z.enum(PRODUCT_BADGES).default('NONE'),
    price: z.number().int('Цена — целое число').min(1, 'Цена больше 0').max(100_000_000),
    discountPercent: z.number().int().min(0).max(MAX_DISCOUNT_PERCENT).default(0),
    stock: z.number().int().min(0).max(1_000_000).default(0),
    minStock: z.number().int().min(0).max(100_000).default(5),
    specs: safeText(0, 120).default(''),
    description: safeText(0, 2000).default(''),
    ikpu: ikpuSchema.nullable().optional(),
    packageCode: packageCodeSchema.nullable().optional(),
  })
  .strict();
export const productUpdateSchema = productCreateSchema
  .omit({ stock: true })
  .partial()
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Нет изменений');
export type ProductCreateInput = z.infer<typeof productCreateSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;

export const adminProductQuerySchema = paginationSchema
  .extend({
    q: z.string().trim().max(100).optional(),
    categoryId: z.coerce.number().int().positive().optional(),
    status: z.enum(PRODUCT_STATUSES).optional(),
  })
  .strict();

export const categoryNameSchema = z
  .string()
  .trim()
  .min(2, 'Минимум 2 символа')
  .max(60)
  .regex(/^[\p{L}\p{N} ,\-—]+$/u, MSG.invalidChars);
export const categoryCreateSchema = z.object({ name: categoryNameSchema }).strict();
export const categoryUpdateSchema = z.object({ name: categoryNameSchema }).strict();

export const orderStatusUpdateSchema = z.object({ status: z.enum(ORDER_STATUSES) }).strict();
export const adminOrderQuerySchema = paginationSchema.extend({ status: z.enum(ORDER_STATUSES).optional() }).strict();

export const stockReceiptSchema = z
  .object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(100_000), note: safeText(0, 200).default('') })
  .strict();
export const stockAdjustSchema = z
  .object({
    productId: z.number().int().positive(),
    stock: z.number().int().min(0).max(1_000_000),
    minStock: z.number().int().min(0).max(100_000).optional(),
    reason: safeText(0, 200).default(''),
  })
  .strict();
