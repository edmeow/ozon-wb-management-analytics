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
  MarketplacesResponse,
  ProductsResponse,
  ReceiptsResponse,
  SaleDetailsResponse,
  SalesResponse,
  StockResponse,
} from '@/lib/types';
import { useTestDb } from '../helpers';
import * as dashboardRoute from '@/app/api/dashboard/route';
import * as productsRoute from '@/app/api/products/route';
import * as marketplacesRoute from '@/app/api/marketplaces/route';
import * as receiptsRoute from '@/app/api/receipts/route';
import * as salesRoute from '@/app/api/sales/route';
import * as saleDetailsRoute from '@/app/api/sales/[id]/details/route';
import * as snapshotRoute from '@/app/api/snapshot/route';
import * as stockRoute from '@/app/api/stock/route';
import { get, json } from './helpers';

let db: Database.Database;

beforeEach(() => {
  db = useTestDb();
});

afterEach(() => {
  setDbForTests(null);
  db.close();
});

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
