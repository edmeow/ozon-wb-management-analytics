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
  ResetResponse,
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
    expect(tableCounts(db).receipts).toBe(4);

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
    expect(tableCounts(db).sales).toBe(4);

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
    expect(tableCounts(db)).toEqual(SEED_COUNTS);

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
      expect(tableCounts(db)).toEqual(SEED_COUNTS);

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
    expect(tableCounts(db)).toEqual(SEED_COUNTS);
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
      expect(tableCounts(db)).toEqual(SEED_COUNTS);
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
    expect(tableCounts(db)).toEqual(SEED_COUNTS);
  });
});
