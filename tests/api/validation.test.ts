import type Database from 'better-sqlite3';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { setDbForTests } from '@/lib/db';
import type { ApiErrorBody } from '@/lib/types';
import { useTestDb } from '../helpers';
import * as dashboardRoute from '@/app/api/dashboard/route';
import * as productsRoute from '@/app/api/products/route';
import * as marketplacesRoute from '@/app/api/marketplaces/route';
import * as receiptsRoute from '@/app/api/receipts/route';
import * as salesRoute from '@/app/api/sales/route';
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
