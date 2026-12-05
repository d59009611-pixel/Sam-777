import { cartSchema } from '../shared/lib/storage';

describe('валидация корзины из localStorage', () => {
  it('принимает корректные строки', () => {
    expect(cartSchema.safeParse([{ productId: 1, quantity: 2 }]).success).toBe(true);
  });
  it.each([
    [[{ productId: 1, quantity: -1 }]],
    [[{ productId: 1, quantity: 0.5 }]],
    [[{ productId: 1, quantity: 1000 }]],
    [[{ productId: 'x', quantity: 1 }]],
    [[{ productId: 1, quantity: 1, price: 1 }].map(({ productId, quantity }) => ({ productId, quantity: String(quantity) }))],
    [{ __proto__: { polluted: true } }],
  ])('отклоняет подменённые данные %#', (v) => {
    expect(cartSchema.safeParse(v).success).toBe(false);
  });
  it('лишние поля (цена) отбрасываются — цену знает только сервер', () => {
    const r = cartSchema.parse([{ productId: 1, quantity: 1, price: 1 }]);
    expect(r[0]).toEqual({ productId: 1, quantity: 1 });
  });
});
