import type Database from 'better-sqlite3';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  createReceipt,
  createSale,
  getDashboard,
} from '@/lib/accounting';
import {
  MAX_KOP,
  MAX_QUANTITY,
  ProductNotFoundError,
  ValidationError,
} from '@/lib/validation';
import { createTestDb } from '../helpers';
import { catchError, getCounts } from './helpers';

describe('Лимиты и целостность', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('createReceipt и createSale отклоняют несуществующий товар без частичной записи', () => {
    const initialCounts = getCounts(db);

    const receiptError = catchError(() =>
      createReceipt(db, {
        occurred_at: '2025-12-08',
        product_id: 99,
        quantity: 1,
        unit_cost_kop: 100,
      }),
    );
    expect(receiptError).toBeInstanceOf(ProductNotFoundError);
    expect(receiptError).toMatchObject({ productId: 99 });
    expect((receiptError as Error).message).toBe('Товар с id 99 не найден');

    const saleError = catchError(() =>
      createSale(db, {
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 99,
        quantity: 1,
        unit_price_kop: 100,
      }),
    );
    expect(saleError).toBeInstanceOf(ProductNotFoundError);
    expect(saleError).toMatchObject({ productId: 99 });

    expect(getCounts(db)).toEqual(initialCounts);
    expect(db.prepare('SELECT COUNT(*) AS n FROM receipts').get()).toEqual({ n: 3 });
  });

  it('createReceipt и createSale отклоняют значения выше MAX_KOP/MAX_QUANTITY без записи', () => {
    const initialCounts = getCounts(db);
    const receiptsCount = () =>
      (db.prepare('SELECT COUNT(*) AS n FROM receipts').get() as { n: number }).n;
    const lotsCount = () =>
      (db.prepare('SELECT COUNT(*) AS n FROM stock_lots').get() as { n: number }).n;
    const initialReceipts = receiptsCount();
    const initialLots = lotsCount();

    const receiptError = catchError(() =>
      createReceipt(db, {
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_cost_kop: MAX_KOP + 1,
      }),
    );
    expect((receiptError as Error).message).toContain('unit_cost_kop');
    expect(receiptsCount()).toBe(initialReceipts);
    expect(lotsCount()).toBe(initialLots);
    expect(getCounts(db)).toEqual(initialCounts);

    const quantityError = catchError(() =>
      createReceipt(db, {
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: MAX_QUANTITY + 1,
        unit_cost_kop: 0,
      }),
    );
    expect((quantityError as Error).message).toContain('quantity');
    expect(receiptsCount()).toBe(initialReceipts);
    expect(lotsCount()).toBe(initialLots);

    const saleError = catchError(() =>
      createSale(db, {
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: MAX_KOP + 1,
      }),
    );
    expect((saleError as Error).message).toContain('unit_price_kop');

    const expensesError = catchError(() =>
      createSale(db, {
        marketplace: 'ozon',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: 0,
        expenses: { commission_kop: MAX_KOP + 1 },
      }),
    );
    expect((expensesError as Error).message).toContain('commission_kop');
    expect(getCounts(db)).toEqual(initialCounts);
  });

  it('агрегатный предохранитель откатывает операцию, превышающую MAX_AGGREGATE_TOTAL', () => {
    const overflowDetails = [
      {
        path: 'body',
        message: 'Суммы и количества операций превышают поддерживаемый диапазон',
      },
    ];

    const seedCounts = getCounts(db);
    const seedDashboard = getDashboard(db);

    // Одна строка в пределах DTO-лимитов теперь сразу превышает агрегатный лимит.
    const immediateError = catchError(() =>
      createReceipt(db, {
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: MAX_QUANTITY,
        unit_cost_kop: MAX_KOP,
      }),
    );
    expect(immediateError).toBeInstanceOf(ValidationError);
    expect((immediateError as ValidationError).details).toEqual(overflowDetails);
    expect(getCounts(db)).toEqual(seedCounts);
    expect(getDashboard(db)).toEqual(seedDashboard);

    // Первый шаг в пределах лимита принимается.
    createReceipt(db, {
      occurred_at: '2025-12-08',
      product_id: 1,
      quantity: 500,
      unit_cost_kop: MAX_KOP,
    });

    const countsBefore = getCounts(db);
    const receiptsBefore = (
      db.prepare('SELECT COUNT(*) AS n FROM receipts').get() as { n: number }
    ).n;
    const lotsBefore = (
      db.prepare('SELECT COUNT(*) AS n FROM stock_lots').get() as { n: number }
    ).n;
    const dashboardBefore = getDashboard(db);

    // Второй шаг выводит сумму за MAX_AGGREGATE_TOTAL и откатывается целиком.
    const overflowError = catchError(() =>
      createReceipt(db, {
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 401,
        unit_cost_kop: MAX_KOP,
      }),
    );
    expect(overflowError).toBeInstanceOf(ValidationError);
    expect((overflowError as ValidationError).details).toEqual(overflowDetails);
    expect(getCounts(db)).toEqual(countsBefore);
    expect(
      (db.prepare('SELECT COUNT(*) AS n FROM receipts').get() as { n: number }).n,
    ).toBe(receiptsBefore);
    expect(
      (db.prepare('SELECT COUNT(*) AS n FROM stock_lots').get() as { n: number }).n,
    ).toBe(lotsBefore);
    expect(getDashboard(db)).toEqual(dashboardBefore);
  });

  it('граница MAX_AGGREGATE_TOTAL: ниже и ровно на границе принимается, выше — откатывается', () => {
    const limitPrice = 717_925_559;

    for (const [price, shouldPass] of [
      [limitPrice - 1, true],
      [limitPrice, true],
      [limitPrice + 1, false],
    ] as const) {
      db.close();
      db = createTestDb();

      createReceipt(db, {
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 900,
        unit_cost_kop: MAX_KOP,
      });

      const countsBefore = getCounts(db);
      const dashboardBefore = getDashboard(db);
      const saleInput = {
        marketplace: 'ozon' as const,
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_price_kop: price,
      };

      if (shouldPass) {
        const created = createSale(db, saleInput);
        expect(created.totals.revenue_kop).toBe(price);
      } else {
        const error = catchError(() => createSale(db, saleInput));
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).details).toEqual([
          {
            path: 'body',
            message: 'Суммы и количества операций превышают поддерживаемый диапазон',
          },
        ]);
        expect(getCounts(db)).toEqual(countsBefore);
        expect(getDashboard(db)).toEqual(dashboardBefore);
      }
    }
  });

  it('legacy-списание с переполненным generated cost_kop отклоняется ValidationError, а не SyntaxError', () => {
    db.prepare(
      `INSERT INTO receipts (receipt_number, supplier, occurred_at)
       VALUES ('LEGACY-1', NULL, '2025-12-01')`,
    ).run();
    const receiptId = (
      db.prepare('SELECT id FROM receipts WHERE receipt_number = ?').get('LEGACY-1') as {
        id: number;
      }
    ).id;
    db.prepare(
      `INSERT INTO stock_lots (receipt_id, product_id, lot_date, quantity_received, unit_cost_kop)
       VALUES (?, 1, '2025-12-01', 2000, 5000000000000000)`,
    ).run(receiptId);
    const lotId = (
      db
        .prepare('SELECT id FROM stock_lots WHERE receipt_id = ?')
        .get(receiptId) as { id: number }
    ).id;

    db.prepare(
      `INSERT INTO sales (marketplace, sale_number, occurred_at)
       VALUES ('ozon', 'LEGACY-S', '2025-12-01')`,
    ).run();
    const saleId = (
      db.prepare('SELECT id FROM sales WHERE sale_number = ?').get('LEGACY-S') as {
        id: number;
      }
    ).id;
    db.prepare(
      `INSERT INTO sale_lines (sale_id, product_id, quantity, unit_price_kop)
       VALUES (?, 1, 2000, 0)`,
    ).run(saleId);
    const lineId = (
      db.prepare('SELECT id FROM sale_lines WHERE sale_id = ?').get(saleId) as {
        id: number;
      }
    ).id;
    db.prepare(
      `INSERT INTO expenses (sale_id, commission_kop, logistics_kop, advertising_kop)
       VALUES (?, 0, 0, 0)`,
    ).run(saleId);
    db.prepare(
      `INSERT INTO fifo_allocations (sale_line_id, stock_lot_id, quantity, unit_cost_kop)
       VALUES (?, ?, 2000, 5000000000000000)`,
    ).run(lineId, lotId);

    // Убеждаемся, что SQLite действительно отдаёт cost_kop в экспоненциальной записи.
    const legacyAllocation = db
      .prepare('SELECT CAST(cost_kop AS TEXT) AS cost_text FROM fifo_allocations WHERE sale_line_id = ?')
      .get(lineId) as { cost_text: string };
    expect(legacyAllocation.cost_text).toBe('1.0e+19');

    const countsBefore = getCounts(db);
    const receiptsBefore = (
      db.prepare('SELECT COUNT(*) AS n FROM receipts').get() as { n: number }
    ).n;
    const lotsBefore = (
      db.prepare('SELECT COUNT(*) AS n FROM stock_lots').get() as { n: number }
    ).n;
    const allocationsBefore = (
      db.prepare('SELECT COUNT(*) AS n FROM fifo_allocations').get() as { n: number }
    ).n;

    const error = catchError(() =>
      createReceipt(db, {
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 1,
        unit_cost_kop: 1,
      }),
    );
    expect(error).toBeInstanceOf(ValidationError);
    expect(error).not.toBeInstanceOf(SyntaxError);
    expect((error as ValidationError).details).toEqual([
      {
        path: 'body',
        message: 'Суммы и количества операций превышают поддерживаемый диапазон',
      },
    ]);
    expect(
      (db.prepare('SELECT COUNT(*) AS n FROM receipts').get() as { n: number }).n,
    ).toBe(receiptsBefore);
    expect(
      (db.prepare('SELECT COUNT(*) AS n FROM stock_lots').get() as { n: number }).n,
    ).toBe(lotsBefore);
    expect(
      (db.prepare('SELECT COUNT(*) AS n FROM fifo_allocations').get() as { n: number }).n,
    ).toBe(allocationsBefore);
    expect(getCounts(db)).toEqual(countsBefore);
  });

});
