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
  ReceiptCreateResponse,
  ReceiptsResponse,
  ResetResponse,
  SaleCreateResponse,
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
import * as snapshotRoute from '@/app/api/snapshot/route';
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

function post(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function tableCounts(): Record<string, number> {
  const count = (table: string): number =>
    (
      db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }
    ).n;
  return {
    products: count('products'),
    receipts: count('receipts'),
    stock_lots: count('stock_lots'),
    sales: count('sales'),
    sale_lines: count('sale_lines'),
    expenses: count('expenses'),
    fifo_allocations: count('fifo_allocations'),
  };
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe('route handler flags', () => {
  it('all routes are force-dynamic node handlers', async () => {
    const resetRoute = await import('@/app/api/reset/route');
    for (const route of [
      dashboardRoute,
      productsRoute,
      marketplacesRoute,
      receiptsRoute,
      salesRoute,
      saleDetailsRoute,
      snapshotRoute,
      stockRoute,
      resetRoute,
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
    expect(body.items[1]).toEqual({
      id: 2,
      receipt_number: 'П-002',
      supplier: 'Поставщик 1',
      occurred_at: '2025-12-03',
      product_id: 1,
      product_name: 'Товар А',
      lot_id: 2,
      lot_date: '2025-12-03',
      quantity: 3,
      unit_cost_kop: 100000,
      total_cost_kop: 300000,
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
    expect(body.items[0]).toEqual({
      product_id: 1,
      internal_sku: 'A',
      product_name: 'Товар А',
      lot_id: 1,
      lot_date: '2025-12-01',
      quantity_received: 1,
      quantity_used: 1,
      quantity_remaining: 0,
      unit_cost_kop: 80000,
      value_kop: 0,
    });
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

describe('GET /api/snapshot', () => {
  it('returns the exact bundle of all read models for the default period', async () => {
    const res = await snapshotRoute.GET(get('/api/snapshot'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await json<Record<string, unknown>>(res);

    const dashboard = await json(
      await dashboardRoute.GET(get('/api/dashboard')),
    );
    const products = await json(await productsRoute.GET(get('/api/products')));
    const marketplaces = await json(
      await marketplacesRoute.GET(get('/api/marketplaces')),
    );
    const receipts = await json(await receiptsRoute.GET(get('/api/receipts')));
    const sales = await json(await salesRoute.GET(get('/api/sales')));
    const stock = await json(await stockRoute.GET(get('/api/stock')));

    expect(body).toEqual({ dashboard, products, marketplaces, receipts, sales, stock });
    expect(body.dashboard).toMatchObject({
      period: { from: '2025-12-01', to: '2025-12-07' },
      revenue_kop: 690000,
      profit_kop: 161000,
    });
    expect(body.stock).toMatchObject({
      date: '2025-12-07',
      totals: { quantity_remaining: 4, value_kop: 280000 },
    });
  });

  it('applies explicit from/to and an independent stock date', async () => {
    const query = 'from=2025-12-05&to=2025-12-06&date=2025-12-05';
    const res = await snapshotRoute.GET(get(`/api/snapshot?${query}`));
    expect(res.status).toBe(200);
    const body = await json<Record<string, unknown>>(res);

    const dashboard = await json(
      await dashboardRoute.GET(get(`/api/dashboard?from=2025-12-05&to=2025-12-06`)),
    );
    const products = await json(
      await productsRoute.GET(get(`/api/products?from=2025-12-05&to=2025-12-06`)),
    );
    const marketplaces = await json(
      await marketplacesRoute.GET(get(`/api/marketplaces?from=2025-12-05&to=2025-12-06`)),
    );
    const receipts = await json(
      await receiptsRoute.GET(get(`/api/receipts?from=2025-12-05&to=2025-12-06`)),
    );
    const sales = await json(
      await salesRoute.GET(get(`/api/sales?from=2025-12-05&to=2025-12-06`)),
    );
    const stock = await json(
      await stockRoute.GET(get('/api/stock?date=2025-12-05')),
    );

    expect(body).toEqual({ dashboard, products, marketplaces, receipts, sales, stock });
    expect(body.stock).toMatchObject({
      date: '2025-12-05',
      totals: { quantity_remaining: 7, value_kop: 500000 },
    });
  });

  it('rejects extra, repeated and invalid query parameters', async () => {
    for (const path of [
      '/api/snapshot?extra=1',
      '/api/snapshot?from=2025-12-01&to=2025-12-07&extra=1',
      '/api/snapshot?from=2025-12-01&from=2025-12-02&to=2025-12-07',
      '/api/snapshot?date=2025-12-01&date=2025-12-02',
      '/api/snapshot?date=2025-02-30',
    ]) {
      const res = await snapshotRoute.GET(get(path));
      expect(res.status).toBe(400);
      const body = await json<ApiErrorBody>(res);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(body.error.details)).toBe(true);
      expect((body.error.details as unknown[]).length).toBeGreaterThan(0);
      expect((body.error.details as Array<{ message: string }>).every((detail) =>
        /[А-Яа-яЁё]/.test(detail.message),
      )).toBe(true);
    }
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
    expect(body.error.details).toEqual([
      { path: '', message: 'Лишние поля запрещены' },
    ]);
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
    expect(body.error.details).toEqual([
      { path: '', message: 'Лишние поля запрещены' },
    ]);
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
    { name: 'snapshot', handler: snapshotRoute.GET, path: '/api/snapshot' },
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

  it('handleRouteError maps nested Zod errors to dotted paths with Russian messages', async () => {
    const { handleRouteError } = await import('@/lib/http');
    const { createSaleSchema } = await import('@/lib/validation');
    let caught: unknown;
    try {
      createSaleSchema.parse({
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: 100,
        expenses: {
          commission_kop: 0,
          logistics_kop: -1,
          advertising_kop: 0,
        },
      });
    } catch (error) {
      caught = error;
    }
    const res = handleRouteError(caught);
    expect(res.status).toBe(400);
    const body = await json<ApiErrorBody>(res);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'expenses.logistics_kop',
          message: 'logistics_kop: не может быть отрицательным',
        }),
      ]),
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

const SEED_COUNTS = {
  products: 2,
  receipts: 3,
  stock_lots: 3,
  sales: 3,
  sale_lines: 3,
  expenses: 3,
  fifo_allocations: 4,
};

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
    expect(tableCounts()).toEqual({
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
    expect(tableCounts()).toEqual(SEED_COUNTS);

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
    expect(tableCounts()).toEqual(SEED_COUNTS);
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
    expect(tableCounts()).toEqual(SEED_COUNTS);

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
    expect(tableCounts()).toEqual({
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
      expect(tableCounts()).toEqual(SEED_COUNTS);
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
    expect(tableCounts()).toEqual(SEED_COUNTS);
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
    expect(tableCounts()).toEqual(SEED_COUNTS);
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
    expect(tableCounts()).toEqual(SEED_COUNTS);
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
      expect(tableCounts()).toEqual(SEED_COUNTS);
    },
  );
});

describe('POST /api/reset', () => {
  it('restores seed data, counts and dashboard after modifications and ignores request body', async () => {
    const created = await receiptsRoute.POST(
      post('/api/receipts', {
        occurred_at: '2025-12-09',
        product_id: 1,
        quantity: 1,
        unit_cost_kop: 50000,
      }),
    );
    expect(created.status).toBe(201);
    expect(tableCounts().receipts).toBe(4);

    const createdSale = await salesRoute.POST(
      post('/api/sales', {
        marketplace: 'wb',
        occurred_at: '2025-12-09',
        product_id: 2,
        quantity: 1,
        unit_price_kop: 120000,
      }),
    );
    expect(createdSale.status).toBe(201);
    expect(tableCounts().sales).toBe(4);

    const resetRoute = await import('@/app/api/reset/route');
    const res = await resetRoute.POST(
      new Request('http://localhost/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{',
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await json<ResetResponse>(res)).toEqual({
      status: 'ok',
      seeded: SEED_COUNTS,
      period: { from: '2025-12-01', to: '2025-12-07' },
    });
    expect(tableCounts()).toEqual(SEED_COUNTS);

    const dashboard = await dashboardRoute.GET(get('/api/dashboard'));
    expect(dashboard.status).toBe(200);
    expect(await json<DashboardResponse>(dashboard)).toEqual({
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

  it('returns 500 INTERNAL_ERROR when seed replay fails with a domain error, rolling back', async () => {
    db.exec(`
      CREATE TRIGGER shrink_lot AFTER INSERT ON stock_lots
      BEGIN
        UPDATE stock_lots SET quantity_received = 1 WHERE id = NEW.id;
      END
    `);
    const resetRoute = await import('@/app/api/reset/route');
    try {
      const res = await resetRoute.POST(
        new Request('http://localhost/api/reset', { method: 'POST' }),
      );
      expect(res.status).toBe(500);
      expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('no-store');
      const raw = await res.text();
      expect(JSON.parse(raw)).toEqual({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Внутренняя ошибка сервера',
        },
      });
      expect(raw).not.toContain('INSUFFICIENT_STOCK');
      expect(raw).not.toContain('Недостаточно');
      expect(raw).not.toContain('stack');
      const body = JSON.parse(raw) as ApiErrorBody;
      expect(body.error.details).toBeUndefined();
      expect(tableCounts()).toEqual(SEED_COUNTS);

      const dashboard = await dashboardRoute.GET(get('/api/dashboard'));
      expect(dashboard.status).toBe(200);
      expect(await json<DashboardResponse>(dashboard)).toMatchObject({
        period: { from: '2025-12-01', to: '2025-12-07' },
        revenue_kop: 690000,
        cost_kop: 400000,
        expenses_kop: 129000,
        profit_kop: 161000,
        margin_pct: 23.33,
        stock: { as_of: '2025-12-07', quantity: 4, value_kop: 280000 },
      });
    } finally {
      db.exec('DROP TRIGGER shrink_lot');
    }

    const recovered = await resetRoute.POST(
      new Request('http://localhost/api/reset', { method: 'POST' }),
    );
    expect(recovered.status).toBe(200);
    expect(await json<ResetResponse>(recovered)).toEqual({
      status: 'ok',
      seeded: SEED_COUNTS,
      period: { from: '2025-12-01', to: '2025-12-07' },
    });
    expect(tableCounts()).toEqual(SEED_COUNTS);
  });

  it('returns 500 INTERNAL_ERROR when seed insert aborts, rolls back, and recovers after trigger removal', async () => {
    db.exec(`
      CREATE TRIGGER fail_seed BEFORE INSERT ON stock_lots
      BEGIN
        SELECT RAISE(ABORT, 'seed failure');
      END
    `);
    const resetRoute = await import('@/app/api/reset/route');
    try {
      const res = await resetRoute.POST(
        new Request('http://localhost/api/reset', { method: 'POST' }),
      );
      expect(res.status).toBe(500);
      expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('no-store');
      const raw = await res.text();
      expect(JSON.parse(raw)).toEqual({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Внутренняя ошибка сервера',
        },
      });
      expect(raw).not.toContain('seed failure');
      expect(raw).not.toContain('stack');
      expect(tableCounts()).toEqual(SEED_COUNTS);
    } finally {
      db.exec('DROP TRIGGER fail_seed');
    }

    const recovered = await resetRoute.POST(
      new Request('http://localhost/api/reset', { method: 'POST' }),
    );
    expect(recovered.status).toBe(200);
    expect(await json<ResetResponse>(recovered)).toEqual({
      status: 'ok',
      seeded: SEED_COUNTS,
      period: { from: '2025-12-01', to: '2025-12-07' },
    });
    expect(tableCounts()).toEqual(SEED_COUNTS);
  });
});
