import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setDbForTests } from '@/lib/db';
import {
  InsufficientStockError,
  NotFoundError,
  ProductNotFoundError,
  ValidationError,
} from '@/lib/validation';
import type {
  ApiErrorBody,
  DashboardResponse,
  MarketplacesResponse,
  ProductsResponse,
  ReceiptsResponse,
  SaleDetailsResponse,
  SalesResponse,
  StockResponse,
} from '@/lib/types';
import { useTestDb } from './helpers';
import * as dashboardRoute from '@/app/api/dashboard/route';
import * as productsRoute from '@/app/api/products/route';
import * as marketplacesRoute from '@/app/api/marketplaces/route';
import * as receiptsRoute from '@/app/api/receipts/route';
import * as salesRoute from '@/app/api/sales/route';
import * as saleDetailsRoute from '@/app/api/sales/[id]/details/route';
import * as stockRoute from '@/app/api/stock/route';

let db: Database.Database;

beforeEach(() => {
  db = useTestDb();
});

afterEach(() => {
  setDbForTests(null);
  db.close();
});

function get(path: string): Request {
  return new Request(`http://localhost${path}`);
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe('read route handler flags', () => {
  it('all read routes are force-dynamic node handlers', () => {
    for (const route of [
      dashboardRoute,
      productsRoute,
      marketplacesRoute,
      receiptsRoute,
      salesRoute,
      saleDetailsRoute,
      stockRoute,
    ]) {
      expect(route.dynamic).toBe('force-dynamic');
      expect(route.runtime).toBe('nodejs');
    }
  });
});

describe('GET /api/dashboard', () => {
  it('returns seed totals for the default period with no-store JSON headers', async () => {
    const res = await dashboardRoute.GET(get('/api/dashboard'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<DashboardResponse>(res);
    expect(body).toEqual({
      period: { from: '2025-12-01', to: '2025-12-07' },
      revenue_kop: 690000,
      cost_kop: 400000,
      expenses_kop: 129000,
      expenses_breakdown: {
        commission_kop: 69000,
        logistics_kop: 27000,
        advertising_kop: 33000,
      },
      profit_kop: 161000,
      margin_pct: 23.33,
      stock: { as_of: '2025-12-07', quantity: 4, value_kop: 280000 },
    });
  });

  it('honours the from/to period filter', async () => {
    const res = await dashboardRoute.GET(
      get('/api/dashboard?from=2025-12-05&to=2025-12-05'),
    );
    expect(res.status).toBe(200);
    const body = await json<DashboardResponse>(res);
    expect(body).toMatchObject({
      period: { from: '2025-12-05', to: '2025-12-05' },
      revenue_kop: 300000,
      cost_kop: 180000,
      expenses_kop: 55000,
      profit_kop: 65000,
      margin_pct: 21.67,
    });
  });

  it('returns zero metrics and null margin for a period without sales', async () => {
    const res = await dashboardRoute.GET(
      get('/api/dashboard?from=2025-12-01&to=2025-12-02'),
    );
    expect(res.status).toBe(200);
    const body = await json<DashboardResponse>(res);
    expect(body).toMatchObject({
      period: { from: '2025-12-01', to: '2025-12-02' },
      revenue_kop: 0,
      cost_kop: 0,
      expenses_kop: 0,
      profit_kop: 0,
      margin_pct: null,
      stock: { as_of: '2025-12-02', quantity: 1, value_kop: 80000 },
    });
  });
});

describe('GET /api/products', () => {
  it('returns the reference product report for 01.12-07.12', async () => {
    const res = await productsRoute.GET(
      get('/api/products?from=2025-12-01&to=2025-12-07'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<ProductsResponse>(res);
    expect(body).toEqual({
      period: { from: '2025-12-01', to: '2025-12-07' },
      items: [
        {
          product_id: 1,
          internal_sku: 'A',
          name: 'Товар А',
          quantity_sold: 3,
          revenue_kop: 450000,
          cost_kop: 280000,
          expenses_kop: 85000,
          profit_kop: 85000,
          margin_pct: 18.89,
          stock_quantity: 1,
          stock_value_kop: 100000,
        },
        {
          product_id: 2,
          internal_sku: 'B',
          name: 'Товар Б',
          quantity_sold: 2,
          revenue_kop: 240000,
          cost_kop: 120000,
          expenses_kop: 44000,
          profit_kop: 76000,
          margin_pct: 31.67,
          stock_quantity: 3,
          stock_value_kop: 180000,
        },
      ],
    });
  });

  it('uses the default period when no query is passed', async () => {
    const res = await productsRoute.GET(get('/api/products'));
    expect(res.status).toBe(200);
    const body = await json<ProductsResponse>(res);
    expect(body.period).toEqual({ from: '2025-12-01', to: '2025-12-07' });
  });
});

describe('GET /api/marketplaces', () => {
  it('returns the reference marketplace report for 01.12-07.12', async () => {
    const res = await marketplacesRoute.GET(
      get('/api/marketplaces?from=2025-12-01&to=2025-12-07'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<MarketplacesResponse>(res);
    expect(body).toEqual({
      period: { from: '2025-12-01', to: '2025-12-07' },
      items: [
        {
          marketplace: 'ozon',
          revenue_kop: 540000,
          cost_kop: 300000,
          expenses_kop: 99000,
          profit_kop: 141000,
          margin_pct: 26.11,
        },
        {
          marketplace: 'wb',
          revenue_kop: 150000,
          cost_kop: 100000,
          expenses_kop: 30000,
          profit_kop: 20000,
          margin_pct: 13.33,
        },
      ],
    });
  });

  it('returns an empty list for a period without sales', async () => {
    const res = await marketplacesRoute.GET(
      get('/api/marketplaces?from=2025-12-01&to=2025-12-02'),
    );
    expect(res.status).toBe(200);
    const body = await json<MarketplacesResponse>(res);
    expect(body.period).toEqual({ from: '2025-12-01', to: '2025-12-02' });
    expect(body.items).toEqual([]);
  });
});

describe('GET /api/receipts', () => {
  it('returns all receipts ordered by occurred_at DESC, id DESC', async () => {
    const res = await receiptsRoute.GET(get('/api/receipts'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<ReceiptsResponse>(res);
    expect(body.items.map((item) => item.id)).toEqual([3, 2, 1]);
    expect(body.items[2]).toEqual({
      id: 1,
      receipt_number: 'П-001',
      supplier: 'Поставщик 1',
      occurred_at: '2025-12-01',
      product_id: 1,
      product_name: 'Товар А',
      lot_id: 1,
      lot_date: '2025-12-01',
      quantity: 1,
      unit_cost_kop: 80000,
      total_cost_kop: 80000,
    });
    expect(body.items[0]).toEqual({
      id: 3,
      receipt_number: 'П-003',
      supplier: 'Поставщик 2',
      occurred_at: '2025-12-04',
      product_id: 2,
      product_name: 'Товар Б',
      lot_id: 3,
      lot_date: '2025-12-04',
      quantity: 5,
      unit_cost_kop: 60000,
      total_cost_kop: 300000,
    });
  });

  it('filters receipts by from/to', async () => {
    const res = await receiptsRoute.GET(
      get('/api/receipts?from=2025-12-01&to=2025-12-03'),
    );
    expect(res.status).toBe(200);
    const body = await json<ReceiptsResponse>(res);
    expect(body.items.map((item) => item.id)).toEqual([2, 1]);
  });
});

describe('GET /api/sales', () => {
  it('returns all sales ordered by occurred_at DESC, id DESC with reference fields', async () => {
    const res = await salesRoute.GET(get('/api/sales'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<SalesResponse>(res);
    expect(body.items.map((item) => item.id)).toEqual([3, 2, 1]);
    expect(body.items[2]).toEqual({
      id: 1,
      marketplace: 'ozon',
      sale_number: 'OZ-001',
      occurred_at: '2025-12-05',
      sale_line_id: 1,
      product_id: 1,
      product_name: 'Товар А',
      quantity: 2,
      unit_price_kop: 150000,
      revenue_kop: 300000,
      cost_kop: 180000,
      expenses_kop: 55000,
      profit_kop: 65000,
      margin_pct: 21.67,
    });
    expect(body.items[1]).toEqual({
      id: 2,
      marketplace: 'wb',
      sale_number: 'WB-001',
      occurred_at: '2025-12-06',
      sale_line_id: 2,
      product_id: 1,
      product_name: 'Товар А',
      quantity: 1,
      unit_price_kop: 150000,
      revenue_kop: 150000,
      cost_kop: 100000,
      expenses_kop: 30000,
      profit_kop: 20000,
      margin_pct: 13.33,
    });
    expect(body.items[0]).toEqual({
      id: 3,
      marketplace: 'ozon',
      sale_number: 'OZ-002',
      occurred_at: '2025-12-07',
      sale_line_id: 3,
      product_id: 2,
      product_name: 'Товар Б',
      quantity: 2,
      unit_price_kop: 120000,
      revenue_kop: 240000,
      cost_kop: 120000,
      expenses_kop: 44000,
      profit_kop: 76000,
      margin_pct: 31.67,
    });
  });

  it('filters sales by from/to', async () => {
    const res = await salesRoute.GET(
      get('/api/sales?from=2025-12-05&to=2025-12-06'),
    );
    expect(res.status).toBe(200);
    const body = await json<SalesResponse>(res);
    expect(body.items.map((item) => item.id)).toEqual([2, 1]);
  });
});

describe('GET /api/stock', () => {
  it('returns stock lots and totals for an explicit date', async () => {
    const res = await stockRoute.GET(get('/api/stock?date=2025-12-07'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<StockResponse>(res);
    expect(body.items).toHaveLength(3);
    expect(body.items.map((item) => item.lot_id)).toEqual([1, 2, 3]);
    expect(body.items[1]).toEqual({
      product_id: 1,
      internal_sku: 'A',
      product_name: 'Товар А',
      lot_id: 2,
      lot_date: '2025-12-03',
      quantity_received: 3,
      quantity_used: 2,
      quantity_remaining: 1,
      unit_cost_kop: 100000,
      value_kop: 100000,
    });
    expect(body.items[2]).toEqual({
      product_id: 2,
      internal_sku: 'B',
      product_name: 'Товар Б',
      lot_id: 3,
      lot_date: '2025-12-04',
      quantity_received: 5,
      quantity_used: 2,
      quantity_remaining: 3,
      unit_cost_kop: 60000,
      value_kop: 180000,
    });
    expect(body.totals).toEqual({ quantity_remaining: 4, value_kop: 280000 });
  });

  it('defaults to the last operation date when date is omitted', async () => {
    const res = await stockRoute.GET(get('/api/stock'));
    expect(res.status).toBe(200);
    const body = await json<StockResponse>(res);
    expect(body.date).toBe('2025-12-07');
    expect(body.totals).toEqual({ quantity_remaining: 4, value_kop: 280000 });
  });

  it('returns empty rows and zero totals before any lot date', async () => {
    const res = await stockRoute.GET(get('/api/stock?date=2025-11-30'));
    expect(res.status).toBe(200);
    const body = await json<StockResponse>(res);
    expect(body.date).toBe('2025-11-30');
    expect(body.items).toEqual([]);
    expect(body.totals).toEqual({ quantity_remaining: 0, value_kop: 0 });
  });

  it('computes stock as of an earlier date excluding future sales', async () => {
    const res = await stockRoute.GET(get('/api/stock?date=2025-12-06'));
    expect(res.status).toBe(200);
    const body = await json<StockResponse>(res);
    expect(body.date).toBe('2025-12-06');
    expect(body.totals).toEqual({ quantity_remaining: 6, value_kop: 400000 });
    const productA = body.items.filter((item) => item.product_id === 1);
    const productB = body.items.filter((item) => item.product_id === 2);
    expect(productA.reduce((sum, item) => sum + item.quantity_remaining, 0)).toBe(1);
    expect(productA.reduce((sum, item) => sum + item.value_kop, 0)).toBe(100000);
    expect(productB.reduce((sum, item) => sum + item.quantity_remaining, 0)).toBe(5);
    expect(productB.reduce((sum, item) => sum + item.value_kop, 0)).toBe(300000);
  });
});

describe('GET /api/sales/:id/details', () => {
  async function fetchDetails(id: string): Promise<Response> {
    return saleDetailsRoute.GET(get(`/api/sales/${id}/details`), {
      params: Promise.resolve({ id }),
    });
  }

  it('returns full sale details for id=1', async () => {
    const res = await fetchDetails('1');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = await json<SaleDetailsResponse>(res);
    expect(body).toEqual({
      sale: {
        id: 1,
        marketplace: 'ozon',
        sale_number: 'OZ-001',
        occurred_at: '2025-12-05',
      },
      line: {
        id: 1,
        product_id: 1,
        product_name: 'Товар А',
        quantity: 2,
        unit_price_kop: 150000,
        revenue_kop: 300000,
      },
      allocations: [
        {
          id: 1,
          stock_lot_id: 1,
          lot_date: '2025-12-01',
          quantity: 1,
          unit_cost_kop: 80000,
          cost_kop: 80000,
        },
        {
          id: 2,
          stock_lot_id: 2,
          lot_date: '2025-12-03',
          quantity: 1,
          unit_cost_kop: 100000,
          cost_kop: 100000,
        },
      ],
      expenses: {
        commission_kop: 30000,
        logistics_kop: 10000,
        advertising_kop: 15000,
        total_kop: 55000,
      },
      totals: {
        cost_kop: 180000,
        profit_kop: 65000,
        margin_pct: 21.67,
      },
    });
  });

  it('returns 404 NOT_FOUND for a missing sale', async () => {
    const res = await fetchDetails('999');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.message).toBe('Продажа не найдена');
    expect(body.error.details).toBeUndefined();
  });

  it.each(['abc', '0', '-1', '1.5', ''])(
    'returns 400 VALIDATION_ERROR for invalid id %j',
    async (id) => {
      const res = await fetchDetails(id);
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(body.error.details)).toBe(true);
      expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
    },
  );

  it('rejects any query string on details for an existing sale', async () => {
    const res = await saleDetailsRoute.GET(
      get('/api/sales/1/details?extra=1'),
      { params: Promise.resolve({ id: '1' }) },
    );
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(body.error.details)).toBe(true);
    expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
  });

  it('rejects repeated query keys on details', async () => {
    const res = await saleDetailsRoute.GET(
      get('/api/sales/1/details?extra=1&extra=2'),
      { params: Promise.resolve({ id: '1' }) },
    );
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'extra' }),
      ]),
    );
  });

  it('rejects a single __proto__ query key on details', async () => {
    const res = await saleDetailsRoute.GET(
      get('/api/sales/1/details?__proto__=x'),
      { params: Promise.resolve({ id: '1' }) },
    );
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    const details = body.error.details as Array<{ path: string; message: string }>;
    expect(details.length).toBeGreaterThan(0);
    expect(
      details.some(
        (detail) =>
          detail.path === '__proto__' || detail.message.includes('__proto__'),
      ),
    ).toBe(true);
  });

  it('rejects repeated __proto__ query keys on details', async () => {
    const res = await saleDetailsRoute.GET(
      get('/api/sales/1/details?__proto__=a&__proto__=b'),
      { params: Promise.resolve({ id: '1' }) },
    );
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: '__proto__',
          message: 'Параметр не должен повторяться',
        }),
      ]),
    );
  });
});

describe('query and path validation', () => {
  const endpoints = [
    { name: 'dashboard', handler: dashboardRoute.GET, path: '/api/dashboard' },
    { name: 'products', handler: productsRoute.GET, path: '/api/products' },
    {
      name: 'marketplaces',
      handler: marketplacesRoute.GET,
      path: '/api/marketplaces',
    },
    { name: 'receipts', handler: receiptsRoute.GET, path: '/api/receipts' },
    { name: 'sales', handler: salesRoute.GET, path: '/api/sales' },
  ];

  it.each(endpoints)(
    '$name rejects incomplete from/to pair with 400 VALIDATION_ERROR',
    async ({ handler, path }) => {
      const res = await handler(get(`${path}?from=2025-12-01`));
      expect(res.status).toBe(400);
      expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.message).toBe('Некорректные параметры запроса');
      expect(body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: 'to' }),
        ]),
      );
    },
  );

  it.each(endpoints)(
    '$name rejects from > to with 400 VALIDATION_ERROR',
    async ({ handler, path }) => {
      const res = await handler(
        get(`${path}?from=2025-12-07&to=2025-12-01`),
      );
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: 'to' }),
        ]),
      );
    },
  );

  it.each(endpoints)(
    '$name rejects a non-existent calendar date with 400 VALIDATION_ERROR',
    async ({ handler, path }) => {
      const res = await handler(
        get(`${path}?from=2025-02-30&to=2025-03-01`),
      );
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: 'from' }),
        ]),
      );
    },
  );

  it.each(endpoints)(
    '$name rejects extra query params with 400 VALIDATION_ERROR',
    async ({ handler, path }) => {
      const res = await handler(
        get(`${path}?from=2025-12-01&to=2025-12-07&extra=1`),
      );
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(body.error.details)).toBe(true);
      expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
    },
  );

  it.each(endpoints)(
    '$name rejects repeated query keys with 400 VALIDATION_ERROR',
    async ({ handler, path }) => {
      const res = await handler(
        get(
          `${path}?from=2025-12-01&from=2025-13-01&to=2025-12-07`,
        ),
      );
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: 'from',
            message: 'Параметр не должен повторяться',
          }),
        ]),
      );
    },
  );

  it('stock rejects repeated query keys even when one value is valid', async () => {
    const res = await stockRoute.GET(
      get('/api/stock?date=2025-13-01&date=2025-12-07'),
    );
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'date',
          message: 'Параметр не должен повторяться',
        }),
      ]),
    );
  });

  it.each(endpoints)(
    '$name rejects repeated __proto__ query keys with 400 VALIDATION_ERROR',
    async ({ handler, path }) => {
      const res = await handler(get(`${path}?__proto__=a&__proto__=b`));
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: '__proto__',
            message: 'Параметр не должен повторяться',
          }),
        ]),
      );
    },
  );

  it.each(endpoints)(
    '$name rejects a single __proto__ query key as an extra field',
    async ({ handler, path }) => {
      const res = await handler(get(`${path}?__proto__=x`));
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(body.error.details)).toBe(true);
      expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
    },
  );

  it('stock rejects repeated __proto__ query keys', async () => {
    const res = await stockRoute.GET(
      get('/api/stock?__proto__=a&__proto__=b'),
    );
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: '__proto__',
          message: 'Параметр не должен повторяться',
        }),
      ]),
    );
  });

  it('stock rejects a single __proto__ query key as an extra field', async () => {
    const res = await stockRoute.GET(get('/api/stock?__proto__=x'));
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(body.error.details)).toBe(true);
    expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
  });

  it('stock rejects an invalid calendar date', async () => {
    const res = await stockRoute.GET(get('/api/stock?date=2025-13-01'));
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'date' }),
      ]),
    );
  });

  it('stock rejects extra query params', async () => {
    const res = await stockRoute.GET(get('/api/stock?foo=bar'));
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(body.error.details)).toBe(true);
    expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
  });

  it('stock rejects malformed date format', async () => {
    const res = await stockRoute.GET(get('/api/stock?date=07.12.2025'));
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'date' }),
      ]),
    );
  });
});

describe('lib/http helpers', () => {
  it('jsonResponse sets JSON content type and no-store caching', async () => {
    const { jsonResponse } = await import('@/lib/http');
    const res = jsonResponse({ ok: true }, 201);
    expect(res.status).toBe(201);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: true });
  });

  it('errorResponse builds the unified error shape with and without details', async () => {
    const { errorResponse } = await import('@/lib/http');
    const withoutDetails = errorResponse(404, 'NOT_FOUND', 'Продажа не найдена');
    expect(withoutDetails.status).toBe(404);
    expect(
      withoutDetails.headers.get('content-type'),
    ).toBe('application/json; charset=utf-8');
    expect(withoutDetails.headers.get('cache-control')).toBe('no-store');
    expect(await withoutDetails.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Продажа не найдена' },
    });

    const withDetails = errorResponse(400, 'VALIDATION_ERROR', 'Ошибка', [
      { path: 'from', message: 'bad' },
    ]);
    expect(await withDetails.json()).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Ошибка',
        details: [{ path: 'from', message: 'bad' }],
      },
    });
  });

  it('parseJsonBody returns parsed data for a valid body', async () => {
    const { parseJsonBody } = await import('@/lib/http');
    const { createReceiptSchema } = await import('@/lib/validation');
    const request = new Request('http://localhost/api/receipts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 2,
        unit_cost_kop: 110000,
      }),
    });
    const parsed = await parseJsonBody(request, createReceiptSchema);
    expect(parsed).toEqual({
      occurred_at: '2025-12-08',
      product_id: 1,
      quantity: 2,
      unit_cost_kop: 110000,
    });
  });

  it('parseJsonBody rejects invalid JSON with ValidationError on body', async () => {
    const { parseJsonBody } = await import('@/lib/http');
    const { createReceiptSchema } = await import('@/lib/validation');
    const request = new Request('http://localhost/api/receipts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });

    await expect(parseJsonBody(request, createReceiptSchema)).rejects.toMatchObject({
      name: 'ValidationError',
      details: [{ path: 'body', message: 'Ожидается корректный JSON' }],
    });
  });

  it('parseJsonBody surfaces schema errors as ZodError', async () => {
    const { parseJsonBody } = await import('@/lib/http');
    const { createReceiptSchema } = await import('@/lib/validation');
    const request = new Request('http://localhost/api/receipts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ occurred_at: '2025-12-08', extra: 1 }),
    });
    await expect(parseJsonBody(request, createReceiptSchema)).rejects.toMatchObject({
      name: 'ZodError',
    });
  });

  it('handleRouteError maps ValidationError to 400 with its details', async () => {
    const { handleRouteError } = await import('@/lib/http');
    const res = handleRouteError(
      new ValidationError([{ path: 'body', message: 'Суммы превышают диапазон' }]),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Некорректные параметры запроса',
        details: [{ path: 'body', message: 'Суммы превышают диапазон' }],
      },
    });
  });

  it('handleRouteError maps ZodError to 400 with dotted paths', async () => {
    const { handleRouteError } = await import('@/lib/http');
    const { periodQuerySchema } = await import('@/lib/validation');
    let caught: unknown;
    try {
      periodQuerySchema.parse({ from: '2025-12-01' });
    } catch (error) {
      caught = error;
    }
    const res = handleRouteError(caught);
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.message).toBe('Некорректные параметры запроса');
    expect(body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'to' })]),
    );
  });

  it('handleRouteError maps ProductNotFoundError to 422 PRODUCT_NOT_FOUND', async () => {
    const { handleRouteError } = await import('@/lib/http');
    const res = handleRouteError(new ProductNotFoundError(42));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: {
        code: 'PRODUCT_NOT_FOUND',
        message: 'Товар с id 42 не найден',
        details: { product_id: 42 },
      },
    });
  });

  it('handleRouteError maps InsufficientStockError to 422 INSUFFICIENT_STOCK', async () => {
    const { handleRouteError } = await import('@/lib/http');
    const error = new InsufficientStockError(2, 'Товар Б', '2025-12-08', 4, 3);
    const res = handleRouteError(error);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: {
        code: 'INSUFFICIENT_STOCK',
        message:
          'Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт',
        details: {
          product_id: 2,
          date: '2025-12-08',
          required: 4,
          available: 3,
        },
      },
    });
  });

  it('handleRouteError maps NotFoundError to 404 NOT_FOUND', async () => {
    const { handleRouteError } = await import('@/lib/http');
    const res = handleRouteError(new NotFoundError());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Продажа не найдена' },
    });
  });

  it('handleRouteError maps unknown errors to 500 without leaking stack traces', async () => {
    const { handleRouteError } = await import('@/lib/http');
    const res = handleRouteError(new Error('secret internal failure'));
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const raw = await res.text();
    expect(JSON.parse(raw)).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Внутренняя ошибка сервера',
      },
    });
    expect(raw).not.toContain('secret internal failure');
    expect(raw).not.toContain('stack');
  });
});
