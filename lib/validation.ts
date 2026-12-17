import { z } from 'zod';

export interface ValidationIssue {
  path: string;
  message: string;
}

export class ValidationError extends Error {
  readonly details: ValidationIssue[];

  constructor(details: ValidationIssue[], message = 'Некорректные параметры запроса') {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

export class InsufficientStockError extends Error {
  constructor(
    readonly productId: number,
    readonly productName: string,
    readonly date: string,
    readonly required: number,
    readonly available: number,
  ) {
    super(
      `Недостаточно остатка товара «${productName}» на ${date}: требуется ${required} шт, доступно ${available} шт`,
    );
    this.name = 'InsufficientStockError';
  }
}

export class ProductNotFoundError extends Error {
  constructor(readonly productId: number) {
    super(`Товар с id ${productId} не найден`);
    this.name = 'ProductNotFoundError';
  }
}

export class NotFoundError extends Error {
  constructor() {
    super('Продажа не найдена');
    this.name = 'NotFoundError';
  }
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const isoDateSchema = z
  .string({ error: 'Ожидается дата в формате YYYY-MM-DD' })
  .regex(ISO_DATE_PATTERN, 'Ожидается дата в формате YYYY-MM-DD')
  .refine(isCalendarDate, 'Указана несуществующая календарная дата');

function strictObjectMessage(issue: { code?: string }): string {
  return issue.code === 'unrecognized_keys'
    ? 'Лишние поля запрещены'
    : 'Ожидается объект';
}

export const periodQuerySchema = z
  .object(
    {
      from: isoDateSchema.optional(),
      to: isoDateSchema.optional(),
    },
    { error: strictObjectMessage },
  )
  .strict()
  .superRefine((value, ctx) => {
    const hasFrom = value.from !== undefined;
    const hasTo = value.to !== undefined;
    if (hasFrom !== hasTo) {
      ctx.addIssue({
        code: 'custom',
        path: hasFrom ? ['to'] : ['from'],
        message: 'Параметры from и to должны передаваться вместе',
      });
    } else if (hasFrom && hasTo && value.from! > value.to!) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Дата from не может быть позже даты to',
      });
    }
  });

export const dateQuerySchema = z
  .object(
    {
      date: isoDateSchema.optional(),
    },
    { error: strictObjectMessage },
  )
  .strict();

export const snapshotQuerySchema = z
  .object(
    {
      from: isoDateSchema.optional(),
      to: isoDateSchema.optional(),
      date: isoDateSchema.optional(),
    },
    { error: strictObjectMessage },
  )
  .strict()
  .superRefine((value, ctx) => {
    const hasFrom = value.from !== undefined;
    const hasTo = value.to !== undefined;
    if (hasFrom !== hasTo) {
      ctx.addIssue({
        code: 'custom',
        path: hasFrom ? ['to'] : ['from'],
        message: 'Параметры from и to должны передаваться вместе',
      });
    } else if (hasFrom && hasTo && value.from! > value.to!) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Дата from не может быть позже даты to',
      });
    }
  });

export const emptyQuerySchema = z
  .object({}, { error: strictObjectMessage })
  .strict();

export const saleIdParamSchema = z
  .string({ error: 'Идентификатор продажи должен быть положительным целым числом' })
  .regex(/^[1-9]\d*$/, 'Идентификатор продажи должен быть положительным целым числом')
  .transform((value) => Number(value))
  .refine(
    (value) => Number.isSafeInteger(value),
    'Идентификатор продажи слишком велик',
  );

function optionalTextSchema(field: string) {
  return z
    .string({ error: `${field}: ожидается строка` })
    .trim()
    .max(200, `${field}: не более 200 символов`)
    .optional();
}

const productIdSchema = z
  .number({ error: 'product_id должен быть целым положительным числом' })
  .int('product_id должен быть целым положительным числом')
  .positive('product_id должен быть целым положительным числом');

export const MAX_QUANTITY = 1_000_000;
export const MAX_KOP = 1_000_000_000;
export const MAX_AGGREGATE_TOTAL = Math.floor(Number.MAX_SAFE_INTEGER / 10000);

function positiveIntSchema(field: string) {
  return z
    .number({ error: `${field}: ожидается целое число` })
    .int(`${field}: ожидается целое число`)
    .min(1, `${field}: должно быть не меньше 1`)
    .max(MAX_QUANTITY, `${field}: должно быть не больше ${MAX_QUANTITY}`);
}

function moneySchema(field: string) {
  return z
    .number({ error: `${field}: ожидается целое число копеек` })
    .int(`${field}: ожидается целое число копеек`)
    .min(0, `${field}: не может быть отрицательным`)
    .max(MAX_KOP, `${field}: должно быть не больше ${MAX_KOP}`);
}

export const createReceiptSchema = z
  .object(
    {
      receipt_number: optionalTextSchema('receipt_number'),
      supplier: optionalTextSchema('supplier'),
      occurred_at: isoDateSchema,
      product_id: productIdSchema,
      quantity: positiveIntSchema('quantity'),
      unit_cost_kop: moneySchema('unit_cost_kop'),
    },
    { error: strictObjectMessage },
  )
  .strict();

const expensesSchema = z
  .object(
    {
      commission_kop: moneySchema('commission_kop').default(0),
      logistics_kop: moneySchema('logistics_kop').default(0),
      advertising_kop: moneySchema('advertising_kop').default(0),
    },
    { error: strictObjectMessage },
  )
  .strict();

export const createSaleSchema = z
  .object(
    {
      marketplace: z.enum(['ozon', 'wb'], {
        error: 'marketplace: допустимы только ozon или wb',
      }),
      sale_number: optionalTextSchema('sale_number'),
      occurred_at: isoDateSchema,
      product_id: productIdSchema,
      quantity: positiveIntSchema('quantity'),
      unit_price_kop: moneySchema('unit_price_kop'),
      expenses: expensesSchema.default({
        commission_kop: 0,
        logistics_kop: 0,
        advertising_kop: 0,
      }),
    },
    { error: strictObjectMessage },
  )
  .strict();

export type CreateReceiptInput = z.input<typeof createReceiptSchema>;
export type CreateSaleInput = z.input<typeof createSaleSchema>;
