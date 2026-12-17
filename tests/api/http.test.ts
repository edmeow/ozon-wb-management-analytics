import type Database from 'better-sqlite3';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { setDbForTests } from '@/lib/db';
import {
  InsufficientStockError,
  NotFoundError,
  ProductNotFoundError,
  ValidationError,
} from '@/lib/validation';
import type { ApiErrorBody } from '@/lib/types';
import { useTestDb } from '../helpers';
import { json } from './helpers';

let db: Database.Database;

beforeEach(() => {
  db = useTestDb();
});

afterEach(() => {
  setDbForTests(null);
  db.close();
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
