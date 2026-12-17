import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  InsufficientStockError,
  MAX_KOP,
  MAX_QUANTITY,
  NotFoundError,
  ProductNotFoundError,
  ValidationError,
  createReceiptSchema,
  createSaleSchema,
  dateQuerySchema,
  isoDateSchema,
  periodQuerySchema,
  saleIdParamSchema,
} from '@/lib/validation';

describe('validation', () => {
  it('isoDateSchema проверяет формат и календарную дату', () => {
    expect(isoDateSchema.parse('2025-12-01')).toBe('2025-12-01');
    expect(isoDateSchema.parse('2024-02-29')).toBe('2024-02-29');
    expect(isoDateSchema.safeParse('2025-02-30').success).toBe(false);
    expect(isoDateSchema.safeParse('2025-13-01').success).toBe(false);
    expect(isoDateSchema.safeParse('2025-1-1').success).toBe(false);
    expect(isoDateSchema.safeParse('2025-12-01T00:00:00Z').success).toBe(false);
  });

  it('periodQuerySchema требует пару дат, from <= to и запрещает лишние поля', () => {
    expect(periodQuerySchema.parse({})).toEqual({});
    expect(
      periodQuerySchema.parse({ from: '2025-12-01', to: '2025-12-07' }),
    ).toEqual({ from: '2025-12-01', to: '2025-12-07' });
    expect(
      periodQuerySchema.safeParse({ from: '2025-12-01' }).success,
    ).toBe(false);
    expect(periodQuerySchema.safeParse({ to: '2025-12-07' }).success).toBe(
      false,
    );
    expect(
      periodQuerySchema.safeParse({ from: '2025-12-08', to: '2025-12-07' })
        .success,
    ).toBe(false);
    expect(
      periodQuerySchema.safeParse({
        from: '2025-12-01',
        to: '2025-12-07',
        extra: 'x',
      }).success,
    ).toBe(false);
  });

  it('dateQuerySchema допускает только date', () => {
    expect(dateQuerySchema.parse({})).toEqual({});
    expect(dateQuerySchema.parse({ date: '2025-12-07' })).toEqual({
      date: '2025-12-07',
    });
    expect(
      dateQuerySchema.safeParse({ date: '2025-12-07', from: '2025-12-01' })
        .success,
    ).toBe(false);
    expect(dateQuerySchema.safeParse({ date: '2025-02-30' }).success).toBe(
      false,
    );
  });

  it('saleIdParamSchema принимает только положительное целое без ведущих нулей', () => {
    expect(saleIdParamSchema.parse('1')).toBe(1);
    expect(saleIdParamSchema.parse('42')).toBe(42);
    expect(saleIdParamSchema.safeParse('0').success).toBe(false);
    expect(saleIdParamSchema.safeParse('01').success).toBe(false);
    expect(saleIdParamSchema.safeParse('-1').success).toBe(false);
    expect(saleIdParamSchema.safeParse('1.5').success).toBe(false);
    expect(saleIdParamSchema.safeParse('abc').success).toBe(false);
  });

  it('createReceiptSchema: trim, strict, целые деньги и количества', () => {
    const parsed = createReceiptSchema.parse({
      receipt_number: '  П-004  ',
      supplier: '  Поставщик 2  ',
      occurred_at: '2025-12-08',
      product_id: 1,
      quantity: 2,
      unit_cost_kop: 110000,
    });
    expect(parsed.receipt_number).toBe('П-004');
    expect(parsed.supplier).toBe('Поставщик 2');
    expect(createReceiptSchema.safeParse({}).success).toBe(false);
    expect(
      createReceiptSchema.safeParse({
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 2,
        unit_cost_kop: 110000,
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      createReceiptSchema.safeParse({
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1.5,
        unit_cost_kop: 110000,
      }).success,
    ).toBe(false);
    expect(
      createReceiptSchema.safeParse({
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_cost_kop: -1,
      }).success,
    ).toBe(false);
    expect(
      createReceiptSchema.safeParse({
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_cost_kop: 100,
        receipt_number: 'x'.repeat(201),
      }).success,
    ).toBe(false);
  });

  it('createSaleSchema: marketplace, expenses strict с default 0', () => {
    const withoutExpenses = createSaleSchema.parse({
      marketplace: 'ozon',
      occurred_at: '2025-12-08',
      product_id: 1,
      quantity: 1,
      unit_price_kop: 100000,
    });
    expect(withoutExpenses.expenses).toEqual({
      commission_kop: 0,
      logistics_kop: 0,
      advertising_kop: 0,
    });

    const partialExpenses = createSaleSchema.parse({
      marketplace: 'wb',
      occurred_at: '2025-12-08',
      product_id: 1,
      quantity: 1,
      unit_price_kop: 100000,
      expenses: { commission_kop: 5000 },
    });
    expect(partialExpenses.expenses).toEqual({
      commission_kop: 5000,
      logistics_kop: 0,
      advertising_kop: 0,
    });

    expect(
      createSaleSchema.safeParse({
        marketplace: 'amazon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: 100000,
      }).success,
    ).toBe(false);
    expect(
      createSaleSchema.safeParse({
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: 100000,
        expenses: { commission_kop: 100, extra: 1 },
      }).success,
    ).toBe(false);
    expect(
      createSaleSchema.safeParse({
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: 100000,
        extra: 1,
      }).success,
    ).toBe(false);
    expect(
      createSaleSchema.safeParse({
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: 100000,
        expenses: { advertising_kop: 1.5 },
      }).success,
    ).toBe(false);
  });

  it('схемы отклоняют quantity > MAX_QUANTITY и *_kop > MAX_KOP', () => {
    const baseReceipt = {
      occurred_at: '2025-12-08',
      product_id: 1,
      quantity: 1,
      unit_cost_kop: 0,
    };
    expect(
      createReceiptSchema.safeParse({ ...baseReceipt, quantity: MAX_QUANTITY })
        .success,
    ).toBe(true);
    expect(
      createReceiptSchema.safeParse({
        ...baseReceipt,
        quantity: MAX_QUANTITY + 1,
      }).success,
    ).toBe(false);
    expect(
      createReceiptSchema.safeParse({ ...baseReceipt, unit_cost_kop: MAX_KOP })
        .success,
    ).toBe(true);
    expect(
      createReceiptSchema.safeParse({
        ...baseReceipt,
        unit_cost_kop: MAX_KOP + 1,
      }).success,
    ).toBe(false);

    const baseSale = {
      marketplace: 'ozon' as const,
      occurred_at: '2025-12-08',
      product_id: 1,
      quantity: 1,
      unit_price_kop: 0,
    };
    expect(
      createSaleSchema.safeParse({ ...baseSale, quantity: MAX_QUANTITY }).success,
    ).toBe(true);
    expect(
      createSaleSchema.safeParse({ ...baseSale, quantity: MAX_QUANTITY + 1 })
        .success,
    ).toBe(false);
    expect(
      createSaleSchema.safeParse({ ...baseSale, unit_price_kop: MAX_KOP })
        .success,
    ).toBe(true);
    expect(
      createSaleSchema.safeParse({ ...baseSale, unit_price_kop: MAX_KOP + 1 })
        .success,
    ).toBe(false);
    for (const field of [
      'commission_kop',
      'logistics_kop',
      'advertising_kop',
    ] as const) {
      expect(
        createSaleSchema.safeParse({
          ...baseSale,
          expenses: { [field]: MAX_KOP + 1 },
        }).success,
      ).toBe(false);
    }
  });

  it('классы ошибок содержат требуемые поля и сообщения', () => {
    const stockError = new InsufficientStockError(
      2,
      'Товар Б',
      '2025-12-08',
      4,
      3,
    );
    expect(stockError).toBeInstanceOf(Error);
    expect(stockError.name).toBe('InsufficientStockError');
    expect(stockError).toMatchObject({
      productId: 2,
      productName: 'Товар Б',
      date: '2025-12-08',
      required: 4,
      available: 3,
    });
    expect(stockError.message).toBe(
      'Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт',
    );

    const productError = new ProductNotFoundError(99);
    expect(productError).toBeInstanceOf(Error);
    expect(productError.name).toBe('ProductNotFoundError');
    expect(productError.productId).toBe(99);
    expect(productError.message).toBe('Товар с id 99 не найден');

    const notFoundError = new NotFoundError();
    expect(notFoundError).toBeInstanceOf(Error);
    expect(notFoundError.name).toBe('NotFoundError');
    expect(notFoundError.message).toBe('Продажа не найдена');

    const validationError = new ValidationError([
      { path: 'from', message: 'Ожидается дата в формате YYYY-MM-DD' },
    ]);
    expect(validationError).toBeInstanceOf(Error);
    expect(validationError.name).toBe('ValidationError');
    expect(validationError.details).toEqual([
      { path: 'from', message: 'Ожидается дата в формате YYYY-MM-DD' },
    ]);
  });
});
