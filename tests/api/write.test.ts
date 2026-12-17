import type Database from 'better-sqlite3';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { setDbForTests } from '@/lib/db';
import type {
  ApiErrorBody,
  DashboardResponse,
  ReceiptCreateResponse,
  ResetResponse,
  SaleCreateResponse,
} from '@/lib/types';
import { useTestDb } from '../helpers';
import * as dashboardRoute from '@/app/api/dashboard/route';
import * as receiptsRoute from '@/app/api/receipts/route';
import * as salesRoute from '@/app/api/sales/route';
import {
  SEED_COUNTS,
  get,
  json,
  post,
  tableCounts,
} from './helpers';

let db: Database.Database;

beforeEach(() => {
  db = useTestDb();
});

afterEach(() => {
  setDbForTests(null);
  db.close();
});

describe('POST /api/sales', () => {
  it('creates a sale, recalculates KPI, rejects shortage and resets to seed (scenario 6)', async () => {
    const created = await salesRoute.POST(
      post('/api/sales', {
        marketplace: 'wb',
        sale_number: 'WB-002',
        occurred_at: '2025-12-08',
        product_id: 2,
        quantity: 1,
        unit_price_kop: 120000,
        expenses: {
          commission_kop: 12000,
          logistics_kop: 5000,
          advertising_kop: 3000,
        },
      }),
    );
    expect(created.status).toBe(201);
    expect(created.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(created.headers.get('cache-control')).toBe('no-store');

    const saleBody = await json<SaleCreateResponse>(created);
    expect(saleBody).toEqual({
      sale: {
        id: 4,
        marketplace: 'wb',
        sale_number: 'WB-002',
        occurred_at: '2025-12-08',
      },
      line: {
        id: 4,
        product_id: 2,
        quantity: 1,
        unit_price_kop: 120000,
      },
      expenses: {
        commission_kop: 12000,
        logistics_kop: 5000,
        advertising_kop: 3000,
        total_kop: 20000,
      },
      allocations: [
        {
          id: 9,
          stock_lot_id: 3,
          lot_date: '2025-12-04',
          quantity: 1,
          unit_cost_kop: 60000,
          cost_kop: 60000,
        },
      ],
      totals: {
        revenue_kop: 120000,
        cost_kop: 60000,
        expenses_kop: 20000,
        profit_kop: 40000,
        margin_pct: 33.33,
      },
      recalculated: true,
    });

    const dashboardAfterSale = await dashboardRoute.GET(
      get('/api/dashboard?from=2025-12-01&to=2025-12-08'),
    );
    expect(dashboardAfterSale.status).toBe(200);
    expect(await json<DashboardResponse>(dashboardAfterSale)).toEqual({
      period: { from: '2025-12-01', to: '2025-12-08' },
      revenue_kop: 810000,
      cost_kop: 460000,
      expenses_kop: 149000,
      expenses_breakdown: {
        commission_kop: 81000,
        logistics_kop: 32000,
        advertising_kop: 36000,
      },
      profit_kop: 201000,
      margin_pct: 24.81,
      stock: { as_of: '2025-12-08', quantity: 3, value_kop: 220000 },
    });

    const rejected = await salesRoute.POST(
      post('/api/sales', {
        marketplace: 'wb',
        sale_number: 'WB-003',
        occurred_at: '2025-12-09',
        product_id: 2,
        quantity: 4,
        unit_price_kop: 120000,
      }),
    );
    expect(rejected.status).toBe(422);
    expect(rejected.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(rejected.headers.get('cache-control')).toBe('no-store');
    const rejectedBody = await json<ApiErrorBody>(rejected);
    expect(rejectedBody).toEqual({
      error: {
        code: 'INSUFFICIENT_STOCK',
        message:
          'Недостаточно остатка товара «Товар Б» на 2025-12-09: требуется 4 шт, доступно 2 шт',
        details: {
          product_id: 2,
          date: '2025-12-09',
          required: 4,
          available: 2,
        },
      },
    });
    expect(tableCounts(db)).toEqual({
      products: 2,
      receipts: 3,
      stock_lots: 3,
      sales: 4,
      sale_lines: 4,
      expenses: 4,
      fifo_allocations: 5,
    });

    const resetRoute = await import('@/app/api/reset/route');
    const resetRes = await resetRoute.POST(post('/api/reset', { ignored: true }));
    expect(resetRes.status).toBe(200);
    expect(resetRes.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(resetRes.headers.get('cache-control')).toBe('no-store');
    expect(await json<ResetResponse>(resetRes)).toEqual({
      status: 'ok',
      seeded: SEED_COUNTS,
      period: { from: '2025-12-01', to: '2025-12-07' },
    });
    expect(tableCounts(db)).toEqual(SEED_COUNTS);

    const dashboardAfterReset = await dashboardRoute.GET(get('/api/dashboard'));
    expect(dashboardAfterReset.status).toBe(200);
    expect(await json<DashboardResponse>(dashboardAfterReset)).toMatchObject({
      period: { from: '2025-12-01', to: '2025-12-07' },
      revenue_kop: 690000,
      cost_kop: 400000,
      expenses_kop: 129000,
      profit_kop: 161000,
      margin_pct: 23.33,
      stock: { as_of: '2025-12-07', quantity: 4, value_kop: 280000 },
    });
  });

  it('rejects a shortage sale on 08.12 without partial writes (scenario 3)', async () => {
    const dashboardBefore = await json<DashboardResponse>(
      await dashboardRoute.GET(get('/api/dashboard')),
    );
    const allocationsBefore = db
      .prepare('SELECT * FROM fifo_allocations ORDER BY id ASC')
      .all();

    const res = await salesRoute.POST(
      post('/api/sales', {
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 2,
        unit_price_kop: 150000,
      }),
    );
    expect(res.status).toBe(422);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(body.error.details).toEqual({
      product_id: 1,
      date: '2025-12-08',
      required: 2,
      available: 1,
    });
    expect(tableCounts(db)).toEqual(SEED_COUNTS);
    expect(
      db.prepare('SELECT * FROM fifo_allocations ORDER BY id ASC').all(),
    ).toEqual(allocationsBefore);

    const dashboardAfter = await json<DashboardResponse>(
      await dashboardRoute.GET(get('/api/dashboard')),
    );
    expect(dashboardAfter).toEqual(dashboardBefore);
  });

  it('rejects a backdated sale on 02.12 that exceeds stock available on that date (scenario 3)', async () => {
    const dashboardBefore = await json<DashboardResponse>(
      await dashboardRoute.GET(get('/api/dashboard')),
    );

    const res = await salesRoute.POST(
      post('/api/sales', {
        marketplace: 'ozon',
        occurred_at: '2025-12-02',
        product_id: 1,
        quantity: 2,
        unit_price_kop: 150000,
      }),
    );
    expect(res.status).toBe(422);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(body.error.details).toEqual({
      product_id: 1,
      date: '2025-12-02',
      required: 2,
      available: 1,
    });
    expect(tableCounts(db)).toEqual(SEED_COUNTS);

    const dashboardAfter = await json<DashboardResponse>(
      await dashboardRoute.GET(get('/api/dashboard')),
    );
    expect(dashboardAfter).toEqual(dashboardBefore);
  });
});

describe('POST /api/receipts', () => {
  it('creates a receipt and lot, recalculates FIFO and returns 201', async () => {
    const res = await receiptsRoute.POST(
      post('/api/receipts', {
        receipt_number: 'П-004',
        supplier: 'Поставщик 2',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 2,
        unit_cost_kop: 110000,
      }),
    );
    expect(res.status).toBe(201);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<ReceiptCreateResponse>(res);
    expect(body).toEqual({
      receipt: {
        id: 4,
        receipt_number: 'П-004',
        supplier: 'Поставщик 2',
        occurred_at: '2025-12-08',
      },
      lot: {
        id: 4,
        receipt_id: 4,
        product_id: 1,
        lot_date: '2025-12-08',
        quantity_received: 2,
        unit_cost_kop: 110000,
      },
      recalculated: true,
    });
    expect(body.lot.lot_date).toBe(body.receipt.occurred_at);
    expect(tableCounts(db)).toEqual({
      products: 2,
      receipts: 4,
      stock_lots: 4,
      sales: 3,
      sale_lines: 3,
      expenses: 3,
      fifo_allocations: 4,
    });
  });
});

describe('write route validation and not-found errors', () => {
  const receiptBase = {
    occurred_at: '2025-12-08',
    product_id: 1,
    quantity: 2,
    unit_cost_kop: 100000,
  };
  const saleBase = {
    marketplace: 'ozon',
    occurred_at: '2025-12-08',
    product_id: 2,
    quantity: 1,
    unit_price_kop: 120000,
  };

  it.each([
    { name: 'receipts', handler: receiptsRoute.POST, base: receiptBase },
    { name: 'sales', handler: salesRoute.POST, base: saleBase },
  ])(
    'POST /api/$name rejects extra and repeated query keys before writing',
    async ({ handler, base }) => {
      for (const query of ['?extra=1', '?extra=1&extra=2']) {
        const res = await handler(post(`/api/${base === receiptBase ? 'receipts' : 'sales'}${query}`, base));
        expect(res.status).toBe(400);
        const body = await json<ApiErrorBody>(res);
        expect(body.error.code).toBe('VALIDATION_ERROR');
        expect(body.error.message).toBe('Некорректные параметры запроса');
        const details = body.error.details as Array<{ path: string; message: string }>;
        expect(details.length).toBeGreaterThan(0);
        expect(details.every((detail) => /[А-Яа-яЁё]/.test(detail.message))).toBe(true);
        expect(details).toEqual(
          expect.arrayContaining([
            expect.objectContaining(
              query.includes('extra=2')
                ? { path: 'extra', message: 'Параметр не должен повторяться' }
                : { message: 'Лишние поля запрещены' },
            ),
          ]),
        );
      }
      expect(tableCounts(db)).toEqual(SEED_COUNTS);
    },
  );

  it('POST /api/receipts reports every missing required field with Russian messages', async () => {
    const res = await receiptsRoute.POST(post('/api/receipts', {}));
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    const details = body.error.details as Array<{ path: string; message: string }>;
    expect(details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'occurred_at' }),
        expect.objectContaining({ path: 'product_id' }),
        expect.objectContaining({ path: 'quantity' }),
        expect.objectContaining({ path: 'unit_cost_kop' }),
      ]),
    );
    expect(details.every((detail) => /[А-Яа-яЁё]/.test(detail.message))).toBe(true);
    expect(tableCounts(db)).toEqual(SEED_COUNTS);
  });

  it('POST /api/receipts rejects unknown product with 422 PRODUCT_NOT_FOUND and no writes', async () => {
    const res = await receiptsRoute.POST(
      post('/api/receipts', { ...receiptBase, product_id: 999 }),
    );
    expect(res.status).toBe(422);
    expect(await json<ApiErrorBody>(res)).toEqual({
      error: {
        code: 'PRODUCT_NOT_FOUND',
        message: 'Товар с id 999 не найден',
        details: { product_id: 999 },
      },
    });
    expect(tableCounts(db)).toEqual(SEED_COUNTS);
  });

  it('POST /api/sales rejects unknown product with 422 PRODUCT_NOT_FOUND and no writes', async () => {
    const res = await salesRoute.POST(
      post('/api/sales', { ...saleBase, product_id: 999 }),
    );
    expect(res.status).toBe(422);
    expect(await json<ApiErrorBody>(res)).toEqual({
      error: {
        code: 'PRODUCT_NOT_FOUND',
        message: 'Товар с id 999 не найден',
        details: { product_id: 999 },
      },
    });
    expect(tableCounts(db)).toEqual(SEED_COUNTS);
  });

  const invalidCases: Array<{
    name: string;
    request: () => Request;
    handler: (request: Request) => Promise<Response>;
  }> = [
    {
      name: 'receipt extra field',
      request: () => post('/api/receipts', { ...receiptBase, extra: 1 }),
      handler: receiptsRoute.POST,
    },
    {
      name: 'receipt non-existent calendar date',
      request: () => post('/api/receipts', { ...receiptBase, occurred_at: '2025-02-30' }),
      handler: receiptsRoute.POST,
    },
    {
      name: 'receipt quantity 0',
      request: () => post('/api/receipts', { ...receiptBase, quantity: 0 }),
      handler: receiptsRoute.POST,
    },
    {
      name: 'receipt fractional price',
      request: () => post('/api/receipts', { ...receiptBase, unit_cost_kop: 100.5 }),
      handler: receiptsRoute.POST,
    },
    {
      name: 'receipt missing required field',
      request: () => {
        const { occurred_at: _omitted, ...rest } = receiptBase;
        return post('/api/receipts', rest);
      },
      handler: receiptsRoute.POST,
    },
    {
      name: 'receipt invalid JSON body',
      request: () =>
        new Request('http://localhost/api/receipts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{',
        }),
      handler: receiptsRoute.POST,
    },
    {
      name: 'sale extra field',
      request: () => post('/api/sales', { ...saleBase, extra: 1 }),
      handler: salesRoute.POST,
    },
    {
      name: 'sale marketplace other',
      request: () => post('/api/sales', { ...saleBase, marketplace: 'other' }),
      handler: salesRoute.POST,
    },
    {
      name: 'sale non-existent calendar date',
      request: () => post('/api/sales', { ...saleBase, occurred_at: '2025-02-30' }),
      handler: salesRoute.POST,
    },
    {
      name: 'sale quantity 0',
      request: () => post('/api/sales', { ...saleBase, quantity: 0 }),
      handler: salesRoute.POST,
    },
    {
      name: 'sale fractional price',
      request: () => post('/api/sales', { ...saleBase, unit_price_kop: 100.5 }),
      handler: salesRoute.POST,
    },
    {
      name: 'sale negative expenses',
      request: () =>
        post('/api/sales', {
          ...saleBase,
          expenses: { commission_kop: 0, logistics_kop: -1, advertising_kop: 0 },
        }),
      handler: salesRoute.POST,
    },
    {
      name: 'sale missing required field',
      request: () => {
        const { marketplace: _omitted, ...rest } = saleBase;
        return post('/api/sales', rest);
      },
      handler: salesRoute.POST,
    },
    {
      name: 'sale invalid JSON body',
      request: () =>
        new Request('http://localhost/api/sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{',
        }),
      handler: salesRoute.POST,
    },
  ];

  it.each(invalidCases)(
    '$name returns 400 VALIDATION_ERROR without writes',
    async ({ request, handler }) => {
      const res = await handler(request());
      expect(res.status).toBe(400);
      expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.message).toBe('Некорректные параметры запроса');
      expect(Array.isArray(body.error.details)).toBe(true);
      expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
      expect(tableCounts(db)).toEqual(SEED_COUNTS);
    },
  );
});
