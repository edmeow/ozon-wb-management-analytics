import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  calcMarginPct,
  createReceipt,
  createSale,
  getDashboard,
  getDashboardSnapshot,
  getMarketplacesReport,
  getProductsReport,
  getSaleDetails,
  getSales,
  getReceipts,
  getStock,
} from '@/lib/accounting';
import {
  InsufficientStockError,
  MAX_AGGREGATE_TOTAL,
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
import { createTestDb } from './helpers';

function getSaleAllocations(db: Database.Database, saleId: number) {
  return db
    .prepare(
      `
      SELECT fa.stock_lot_id, fa.quantity, fa.unit_cost_kop, fa.cost_kop
      FROM fifo_allocations fa
      JOIN sale_lines sl ON sl.id = fa.sale_line_id
      WHERE sl.sale_id = ?
      ORDER BY fa.id ASC
      `,
    )
    .all(saleId);
}

function getCounts(db: Database.Database) {
  const count = (table: string): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return {
    sales: count('sales'),
    sale_lines: count('sale_lines'),
    expenses: count('expenses'),
    fifo_allocations: count('fifo_allocations'),
  };
}

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Ожидалось исключение, но его не произошло');
}

describe('accounting', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('сценарий 1: FIFO через несколько партий и остатки на 07.12', () => {
    expect(getSaleAllocations(db, 1)).toEqual([
      { stock_lot_id: 1, quantity: 1, unit_cost_kop: 80000, cost_kop: 80000 },
      { stock_lot_id: 2, quantity: 1, unit_cost_kop: 100000, cost_kop: 100000 },
    ]);
    expect(getSaleAllocations(db, 2)).toEqual([
      { stock_lot_id: 2, quantity: 1, unit_cost_kop: 100000, cost_kop: 100000 },
    ]);
    expect(getSaleAllocations(db, 3)).toEqual([
      { stock_lot_id: 3, quantity: 2, unit_cost_kop: 60000, cost_kop: 120000 },
    ]);

    const stock = getStock(db, '2025-12-07');
    expect(stock).toEqual({
      date: '2025-12-07',
      items: [
        {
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
        },
        {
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
        },
        {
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
        },
      ],
      totals: { quantity_remaining: 4, value_kop: 280000 },
    });

    const details = getSaleDetails(db, 1);
    expect(details).not.toBeNull();
    expect(details!.allocations).toHaveLength(2);
    expect(details!.expenses.total_kop).toBe(55000);
    expect(details!.totals).toEqual({
      cost_kop: 180000,
      profit_kop: 65000,
      margin_pct: 21.67,
    });
  });

  it('getDashboardSnapshot возвращает согласованный набор seed-данных', () => {
    const snapshot = getDashboardSnapshot(db);
    const dashboard = getDashboard(db);
    const from = dashboard.period.from ?? undefined;
    const to = dashboard.period.to ?? undefined;
    expect(snapshot).toEqual({
      dashboard,
      products: getProductsReport(db, from, to),
      marketplaces: getMarketplacesReport(db, from, to),
      receipts: getReceipts(db, from, to),
      sales: getSales(db, from, to),
      stock: getStock(db, to),
    });
    expect(snapshot.dashboard.revenue_kop).toBe(690000);
    expect(snapshot.dashboard.profit_kop).toBe(161000);
    expect(snapshot.stock).toMatchObject({
      date: '2025-12-07',
      totals: { quantity_remaining: 4, value_kop: 280000 },
    });

    const custom = getDashboardSnapshot(db, '2025-12-05', '2025-12-06', '2025-12-05');
    expect(custom.dashboard).toEqual(getDashboard(db, '2025-12-05', '2025-12-06'));
    expect(custom.products).toEqual(
      getProductsReport(db, '2025-12-05', '2025-12-06'),
    );
    expect(custom.marketplaces).toEqual(
      getMarketplacesReport(db, '2025-12-05', '2025-12-06'),
    );
    expect(custom.receipts).toEqual(getReceipts(db, '2025-12-05', '2025-12-06'));
    expect(custom.sales).toEqual(getSales(db, '2025-12-05', '2025-12-06'));
    expect(custom.stock).toEqual(getStock(db, '2025-12-05'));
    expect(custom.stock.date).toBe('2025-12-05');
  });

  it('FIFO в один день: доступность партии с той же датой и порядок (lot_date, id) / (occurred_at, id)', () => {
    const lotA = createReceipt(db, {
      occurred_at: '2025-12-10',
      product_id: 1,
      quantity: 1,
      unit_cost_kop: 120000,
    });
    const lotB = createReceipt(db, {
      occurred_at: '2025-12-10',
      product_id: 1,
      quantity: 1,
      unit_cost_kop: 130000,
    });
    const saleA = createSale(db, {
      marketplace: 'ozon',
      occurred_at: '2025-12-10',
      product_id: 1,
      quantity: 2,
      unit_price_kop: 200000,
    });
    const saleB = createSale(db, {
      marketplace: 'wb',
      occurred_at: '2025-12-10',
      product_id: 1,
      quantity: 1,
      unit_price_kop: 200000,
    });

    expect(lotA.lot.id).toBeLessThan(lotB.lot.id);
    expect(saleA.sale.id).toBeLessThan(saleB.sale.id);
    expect(getSaleAllocations(db, saleA.sale.id)).toEqual([
      { stock_lot_id: 2, quantity: 1, unit_cost_kop: 100000, cost_kop: 100000 },
      {
        stock_lot_id: lotA.lot.id,
        quantity: 1,
        unit_cost_kop: 120000,
        cost_kop: 120000,
      },
    ]);
    expect(getSaleAllocations(db, saleB.sale.id)).toEqual([
      {
        stock_lot_id: lotB.lot.id,
        quantity: 1,
        unit_cost_kop: 130000,
        cost_kop: 130000,
      },
    ]);
    expect(saleA.totals.cost_kop).toBe(220000);
    expect(saleB.totals.cost_kop).toBe(130000);
  });

  it('сценарий 2: backdated-поступление 02.12 пересчитывает FIFO и метрики', () => {
    const created = createReceipt(db, {
      receipt_number: 'П-004',
      supplier: 'Поставщик 2',
      occurred_at: '2025-12-02',
      product_id: 1,
      quantity: 1,
      unit_cost_kop: 90000,
    });
    expect(created.recalculated).toBe(true);
    expect(created.receipt.occurred_at).toBe('2025-12-02');
    expect(created.lot).toMatchObject({
      product_id: 1,
      lot_date: '2025-12-02',
      quantity_received: 1,
      unit_cost_kop: 90000,
    });
    const newLotId = created.lot.id;

    expect(getSaleAllocations(db, 1)).toEqual([
      { stock_lot_id: 1, quantity: 1, unit_cost_kop: 80000, cost_kop: 80000 },
      {
        stock_lot_id: newLotId,
        quantity: 1,
        unit_cost_kop: 90000,
        cost_kop: 90000,
      },
    ]);
    expect(getSaleAllocations(db, 2)).toEqual([
      { stock_lot_id: 2, quantity: 1, unit_cost_kop: 100000, cost_kop: 100000 },
    ]);
    expect(getSaleAllocations(db, 3)).toEqual([
      { stock_lot_id: 3, quantity: 2, unit_cost_kop: 60000, cost_kop: 120000 },
    ]);
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM fifo_allocations').get(),
    ).toEqual({ n: 4 });

    const products = getProductsReport(db, '2025-12-01', '2025-12-07');
    const productA = products.items.find((item) => item.product_id === 1)!;
    expect(productA.cost_kop).toBe(270000);
    expect(productA.profit_kop).toBe(95000);
    expect(productA.stock_quantity).toBe(2);
    expect(productA.stock_value_kop).toBe(200000);

    const stock = getStock(db, '2025-12-07');
    const lot2 = stock.items.find((item) => item.lot_id === 2)!;
    expect(lot2.quantity_remaining).toBe(2);
    expect(lot2.value_kop).toBe(200000);
  });

  it('сценарий 3: продажа при недостатке остатка отклоняется без частичной записи', () => {
    const initialCounts = getCounts(db);
    expect(initialCounts).toEqual({
      sales: 3,
      sale_lines: 3,
      expenses: 3,
      fifo_allocations: 4,
    });
    const initialDashboard = getDashboard(db);

    const futureError = catchError(() =>
      createSale(db, {
        marketplace: 'ozon',
        sale_number: 'OZ-003',
        occurred_at: '2025-12-08',
        product_id: 1,
        quantity: 2,
        unit_price_kop: 150000,
      }),
    );
    expect(futureError).toBeInstanceOf(InsufficientStockError);
    expect(futureError).toMatchObject({
      productId: 1,
      productName: 'Товар А',
      date: '2025-12-08',
      required: 2,
      available: 1,
    });
    expect((futureError as Error).message).toBe(
      'Недостаточно остатка товара «Товар А» на 2025-12-08: требуется 2 шт, доступно 1 шт',
    );
    expect(getCounts(db)).toEqual(initialCounts);
    expect(getDashboard(db)).toEqual(initialDashboard);

    const pastError = catchError(() =>
      createSale(db, {
        marketplace: 'ozon',
        sale_number: 'OZ-004',
        occurred_at: '2025-12-02',
        product_id: 1,
        quantity: 2,
        unit_price_kop: 150000,
      }),
    );
    expect(pastError).toBeInstanceOf(InsufficientStockError);
    expect(pastError).toMatchObject({
      productId: 1,
      productName: 'Товар А',
      date: '2025-12-02',
      required: 2,
      available: 1,
    });
    expect(getCounts(db)).toEqual(initialCounts);
    expect(getDashboard(db)).toEqual(initialDashboard);
  });

  it('сценарий 4: метрики и фильтр периода', () => {
    const full = getDashboard(db, '2025-12-01', '2025-12-07');
    expect(full).toEqual({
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

    const twoDays = getDashboard(db, '2025-12-05', '2025-12-06');
    expect(twoDays).toMatchObject({
      period: { from: '2025-12-05', to: '2025-12-06' },
      revenue_kop: 450000,
      cost_kop: 280000,
      expenses_kop: 85000,
      profit_kop: 85000,
      margin_pct: 18.89,
    });
    expect(twoDays.stock).toEqual({
      as_of: '2025-12-06',
      quantity: 6,
      value_kop: 400000,
    });

    const oneDay = getDashboard(db, '2025-12-05', '2025-12-05');
    expect(oneDay).toMatchObject({
      period: { from: '2025-12-05', to: '2025-12-05' },
      revenue_kop: 300000,
      cost_kop: 180000,
      expenses_kop: 55000,
      profit_kop: 65000,
      margin_pct: 21.67,
    });
    expect(oneDay.stock).toEqual({
      as_of: '2025-12-05',
      quantity: 7,
      value_kop: 500000,
    });

    const noSales = getDashboard(db, '2025-12-01', '2025-12-02');
    expect(noSales).toEqual({
      period: { from: '2025-12-01', to: '2025-12-02' },
      revenue_kop: 0,
      cost_kop: 0,
      expenses_kop: 0,
      expenses_breakdown: {
        commission_kop: 0,
        logistics_kop: 0,
        advertising_kop: 0,
      },
      profit_kop: 0,
      margin_pct: null,
      stock: { as_of: '2025-12-02', quantity: 1, value_kop: 80000 },
    });

    const defaultPeriod = getDashboard(db);
    expect(defaultPeriod.period).toEqual({
      from: '2025-12-01',
      to: '2025-12-07',
    });
    expect(defaultPeriod).toEqual(full);

    expect(getStock(db).date).toBe('2025-12-07');
  });

  it('сценарий 4 (дополнительно): пустая БД даёт null-период и нулевые показатели', () => {
    db.exec(`
      DELETE FROM fifo_allocations;
      DELETE FROM expenses;
      DELETE FROM sale_lines;
      DELETE FROM sales;
      DELETE FROM stock_lots;
      DELETE FROM receipts;
      DELETE FROM products;
    `);

    expect(getDashboard(db)).toEqual({
      period: { from: null, to: null },
      revenue_kop: 0,
      cost_kop: 0,
      expenses_kop: 0,
      expenses_breakdown: {
        commission_kop: 0,
        logistics_kop: 0,
        advertising_kop: 0,
      },
      profit_kop: 0,
      margin_pct: null,
      stock: { as_of: null, quantity: 0, value_kop: 0 },
    });
    expect(getStock(db)).toEqual({
      date: null,
      items: [],
      totals: { quantity_remaining: 0, value_kop: 0 },
    });
    expect(getProductsReport(db)).toEqual({
      period: { from: null, to: null },
      items: [],
    });
    expect(getMarketplacesReport(db)).toEqual({
      period: { from: null, to: null },
      items: [],
    });
  });

  it('сценарий 5: агрегация по товарам, площадкам и эталонный SQL', () => {
    const products = getProductsReport(db, '2025-12-01', '2025-12-07');
    expect(products).toEqual({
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

    const marketplaces = getMarketplacesReport(db, '2025-12-01', '2025-12-07');
    expect(marketplaces).toEqual({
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

    const dashboard = getDashboard(db, '2025-12-01', '2025-12-07');
    const productTotals = products.items.reduce(
      (acc, item) => ({
        revenue_kop: acc.revenue_kop + item.revenue_kop,
        cost_kop: acc.cost_kop + item.cost_kop,
        expenses_kop: acc.expenses_kop + item.expenses_kop,
        profit_kop: acc.profit_kop + item.profit_kop,
      }),
      { revenue_kop: 0, cost_kop: 0, expenses_kop: 0, profit_kop: 0 },
    );
    const marketplaceTotals = marketplaces.items.reduce(
      (acc, item) => ({
        revenue_kop: acc.revenue_kop + item.revenue_kop,
        cost_kop: acc.cost_kop + item.cost_kop,
        expenses_kop: acc.expenses_kop + item.expenses_kop,
        profit_kop: acc.profit_kop + item.profit_kop,
      }),
      { revenue_kop: 0, cost_kop: 0, expenses_kop: 0, profit_kop: 0 },
    );
    const dashboardTotals = {
      revenue_kop: dashboard.revenue_kop,
      cost_kop: dashboard.cost_kop,
      expenses_kop: dashboard.expenses_kop,
      profit_kop: dashboard.profit_kop,
    };
    expect(productTotals).toEqual(dashboardTotals);
    expect(marketplaceTotals).toEqual(dashboardTotals);

    const sql = fs.readFileSync(
      path.join(process.cwd(), 'lib', 'report.sql'),
      'utf8',
    );
    expect(sql).toContain('-- sqlite-report');
    const rows = db.prepare(sql).all('2025-12-01', '2025-12-07');
    expect(rows).toEqual([
      {
        dimension: 'product',
        product_id: 1,
        name: 'Товар А',
        revenue_kop: 450000,
        cost_kop: 280000,
        expense_kop: 85000,
        profit_kop: 85000,
        margin_pct: 18.89,
      },
      {
        dimension: 'product',
        product_id: 2,
        name: 'Товар Б',
        revenue_kop: 240000,
        cost_kop: 120000,
        expense_kop: 44000,
        profit_kop: 76000,
        margin_pct: 31.67,
      },
      {
        dimension: 'marketplace',
        product_id: null,
        name: 'ozon',
        revenue_kop: 540000,
        cost_kop: 300000,
        expense_kop: 99000,
        profit_kop: 141000,
        margin_pct: 26.11,
      },
      {
        dimension: 'marketplace',
        product_id: null,
        name: 'wb',
        revenue_kop: 150000,
        cost_kop: 100000,
        expense_kop: 30000,
        profit_kop: 20000,
        margin_pct: 13.33,
      },
    ]);
  });

  it('getReceipts и getSales возвращают DTO с фильтром и сортировкой', () => {
    const receipts = getReceipts(db);
    expect(receipts.items.map((item) => item.id)).toEqual([3, 2, 1]);
    expect(receipts.items[0]).toEqual({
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
    expect(
      getReceipts(db, '2025-12-02', '2025-12-03').items.map((item) => item.id),
    ).toEqual([2]);

    const sales = getSales(db);
    expect(sales.items.map((item) => item.id)).toEqual([3, 2, 1]);
    expect(sales.items[2]).toEqual({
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
    expect(
      getSales(db, '2025-12-06', '2025-12-07').items.map((item) => item.id),
    ).toEqual([3, 2]);

    expect(getSaleDetails(db, 999)).toBeNull();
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

  it('паритет маржинальности calcMarginPct и report.sql на tie и крупных значениях', () => {
    const sql = fs.readFileSync(
      path.join(process.cwd(), 'lib', 'report.sql'),
      'utf8',
    );
    type MarginRow = {
      dimension: string;
      revenue_kop: number;
      cost_kop: number;
      expense_kop: number;
      profit_kop: number;
      margin_pct: number | null;
    };
    const getRows = () =>
      db.prepare(sql).all('2025-12-01', '2025-12-07') as MarginRow[];
    const clearSalesData = () =>
      db.exec(`
        DELETE FROM fifo_allocations;
        DELETE FROM expenses;
        DELETE FROM sale_lines;
        DELETE FROM sales;
      `);
    const insertSimpleCase = (revenue: number, profit: number) => {
      clearSalesData();
      const expenses = revenue - profit;
      db.prepare(
        `INSERT INTO sales (id, marketplace, sale_number, occurred_at)
         VALUES (1, 'ozon', 'CASE', '2025-12-05')`,
      ).run();
      db.prepare(
        `INSERT INTO sale_lines (id, sale_id, product_id, quantity, unit_price_kop)
         VALUES (1, 1, 1, 1, ?)`,
      ).run(revenue);
      db.prepare(
        `INSERT INTO expenses (id, sale_id, commission_kop, logistics_kop, advertising_kop)
         VALUES (1, 1, ?, 0, 0)`,
      ).run(expenses);
    };
    const expectParity = (revenue: number, profit: number) => {
      const expected = calcMarginPct(revenue, profit);
      const rows = getRows();
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.revenue_kop).toBe(revenue);
        expect(row.profit_kop).toBe(profit);
        expect(row.margin_pct).toBe(expected);
      }
      const products = getProductsReport(db, '2025-12-01', '2025-12-07');
      const product = products.items.find((item) => item.product_id === 1)!;
      expect(product.margin_pct).toBe(expected);
    };

    // Явные tie-кейсы: .5 округляется к +infinity, включая отрицательные.
    const tieCases: Array<[number, number]> = [
      [800, 1],
      [800, -1],
      [200, 1],
      [200, -1],
      [3, 1],
      [3, -1],
      [7, 2],
      [7, -2],
      [12345, 6789],
      [12345, -6789],
    ];
    for (const [revenue, profit] of tieCases) {
      insertSimpleCase(revenue, profit);
      expectParity(revenue, profit);
    }
    expect(calcMarginPct(800, -1)).toBe(-0.12);
    expect(calcMarginPct(800, 1)).toBe(0.13);

    // Детерминированная серия псевдослучайных кейсов в пределах лимитов.
    for (let i = 1; i <= 30; i += 1) {
      const revenue = ((i * 37 + 13) % 100_000) + 1;
      const profit = ((i * 101 + 7) % (2 * revenue + 1)) - revenue;
      insertSimpleCase(revenue, profit);
      expectParity(revenue, profit);
    }

    // Крупный принятый кейс: revenue 400, cost 400000000000 => profit -399999999600.
    db.exec(`
      DELETE FROM fifo_allocations;
      DELETE FROM expenses;
      DELETE FROM sale_lines;
      DELETE FROM sales;
      DELETE FROM stock_lots;
      DELETE FROM receipts;
    `);
    createReceipt(db, {
      occurred_at: '2025-12-05',
      product_id: 1,
      quantity: 400,
      unit_cost_kop: MAX_KOP,
    });
    const largeSale = createSale(db, {
      marketplace: 'ozon',
      occurred_at: '2025-12-05',
      product_id: 1,
      quantity: 400,
      unit_price_kop: 1,
    });
    expect(largeSale.totals).toMatchObject({
      revenue_kop: 400,
      cost_kop: 400_000_000_000,
      profit_kop: -399_999_999_600,
    });
    expectParity(400, -399_999_999_600);
  });

  it('регрессия: revenue 700000299999 / profit 699965299984 даёт 99.99 во всех отчётах', () => {
    db.exec(`
      DELETE FROM fifo_allocations;
      DELETE FROM expenses;
      DELETE FROM sale_lines;
      DELETE FROM sales;
      DELETE FROM stock_lots;
      DELETE FROM receipts;
    `);
    db.prepare(
      `INSERT INTO sales (id, marketplace, sale_number, occurred_at)
       VALUES (1, 'ozon', 'EDGE-1', '2025-12-05')`,
    ).run();
    db.prepare(
      `INSERT INTO sale_lines (id, sale_id, product_id, quantity, unit_price_kop)
       VALUES (1, 1, 1, 1, 700000299999)`,
    ).run();
    db.prepare(
      `INSERT INTO expenses (id, sale_id, commission_kop, logistics_kop, advertising_kop)
       VALUES (1, 1, 35000015, 0, 0)`,
    ).run();

    expect(calcMarginPct(700000299999, 699965299984)).toBe(99.99);

    const products = getProductsReport(db, '2025-12-01', '2025-12-07');
    const product = products.items.find((item) => item.product_id === 1)!;
    expect(product).toMatchObject({
      revenue_kop: 700000299999,
      cost_kop: 0,
      expenses_kop: 35000015,
      profit_kop: 699965299984,
      margin_pct: 99.99,
    });

    const sales = getSales(db, '2025-12-01', '2025-12-07');
    expect(sales.items).toHaveLength(1);
    expect(sales.items[0]).toMatchObject({
      revenue_kop: 700000299999,
      expenses_kop: 35000015,
      profit_kop: 699965299984,
      margin_pct: 99.99,
    });

    const sql = fs.readFileSync(
      path.join(process.cwd(), 'lib', 'report.sql'),
      'utf8',
    );
    const rows = db.prepare(sql).all('2025-12-01', '2025-12-07') as Array<{
      revenue_kop: number;
      expense_kop: number;
      profit_kop: number;
      margin_pct: number | null;
    }>;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({
        revenue_kop: 700000299999,
        expense_kop: 35000015,
        profit_kop: 699965299984,
        margin_pct: 99.99,
      });
    }
  });

  it('регрессия: legacy-строка revenue/profit 1e15 даёт 100 в API и report.sql', () => {
    db.exec(`
      DELETE FROM fifo_allocations;
      DELETE FROM expenses;
      DELETE FROM sale_lines;
      DELETE FROM sales;
      DELETE FROM stock_lots;
      DELETE FROM receipts;
    `);
    db.prepare(
      `INSERT INTO receipts (id, receipt_number, supplier, occurred_at)
       VALUES (1, 'LEGACY-R', NULL, '2025-12-05')`,
    ).run();
    db.prepare(
      `INSERT INTO stock_lots
         (id, receipt_id, product_id, lot_date, quantity_received, unit_cost_kop)
       VALUES (1, 1, 1, '2025-12-05', 1, 0)`,
    ).run();
    db.prepare(
      `INSERT INTO sales (id, marketplace, sale_number, occurred_at)
       VALUES (1, 'ozon', 'LEGACY-S', '2025-12-05')`,
    ).run();
    db.prepare(
      `INSERT INTO sale_lines (id, sale_id, product_id, quantity, unit_price_kop)
       VALUES (1, 1, 1, 1, 1000000000000000)`,
    ).run();
    db.prepare(
      `INSERT INTO expenses (id, sale_id, commission_kop, logistics_kop, advertising_kop)
       VALUES (1, 1, 0, 0, 0)`,
    ).run();
    db.prepare(
      `INSERT INTO fifo_allocations
         (id, sale_line_id, stock_lot_id, quantity, unit_cost_kop)
       VALUES (1, 1, 1, 1, 0)`,
    ).run();

    expect(calcMarginPct(1e15, 1e15)).toBe(100);

    const products = getProductsReport(db, '2025-12-01', '2025-12-07');
    const product = products.items.find((item) => item.product_id === 1)!;
    expect(product).toMatchObject({
      revenue_kop: 1000000000000000,
      cost_kop: 0,
      expenses_kop: 0,
      profit_kop: 1000000000000000,
      margin_pct: 100,
    });

    const sql = fs.readFileSync(
      path.join(process.cwd(), 'lib', 'report.sql'),
      'utf8',
    );
    const rows = db.prepare(sql).all('2025-12-01', '2025-12-07') as Array<{
      revenue_kop: number;
      profit_kop: number;
      margin_pct: number | null;
    }>;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({
        revenue_kop: 1000000000000000,
        profit_kop: 1000000000000000,
        margin_pct: 100,
      });
    }
  });

  it('регрессия: минимальная int64-прибыль legacy-продажи не ломает report.sql и API', () => {
    db.exec(`
      DELETE FROM fifo_allocations;
      DELETE FROM expenses;
      DELETE FROM sale_lines;
      DELETE FROM sales;
      DELETE FROM stock_lots;
      DELETE FROM receipts;
    `);
    db.prepare(
      `INSERT INTO receipts (id, receipt_number, supplier, occurred_at)
       VALUES (1, 'LEGACY-MIN', NULL, '2025-12-05')`,
    ).run();
    db.prepare(
      `INSERT INTO stock_lots
         (id, receipt_id, product_id, lot_date, quantity_received, unit_cost_kop)
       VALUES (1, 1, 1, '2025-12-05', 2048, 4503599627370495)`,
    ).run();
    db.prepare(
      `INSERT INTO sales (id, marketplace, sale_number, occurred_at)
       VALUES (1, 'ozon', 'LEGACY-MIN-S', '2025-12-05')`,
    ).run();
    db.prepare(
      `INSERT INTO sale_lines (id, sale_id, product_id, quantity, unit_price_kop)
       VALUES (1, 1, 1, 2048, 1)`,
    ).run();
    db.prepare(
      `INSERT INTO expenses (id, sale_id, commission_kop, logistics_kop, advertising_kop)
       VALUES (1, 1, 0, 0, 4096)`,
    ).run();
    db.prepare(
      `INSERT INTO fifo_allocations
         (id, sale_line_id, stock_lot_id, quantity, unit_cost_kop)
       VALUES (1, 1, 1, 2048, 4503599627370495)`,
    ).run();

    const sql = fs.readFileSync(
      path.join(process.cwd(), 'lib', 'report.sql'),
      'utf8',
    );
    const rows = db.prepare(sql).all('2025-12-01', '2025-12-07') as Array<{
      dimension: string;
      revenue_kop: number;
      expense_kop: number;
      profit_kop: number;
      margin_pct: number | null;
    }>;
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.dimension).sort()).toEqual([
      'marketplace',
      'product',
    ]);
    for (const row of rows) {
      expect(row.revenue_kop).toBe(2048);
      expect(row.expense_kop).toBe(4096);
      expect(row.profit_kop).toBe(-9223372036854775808);
      expect(typeof row.margin_pct).toBe('number');
      expect(Number.isFinite(row.margin_pct)).toBe(true);
    }

    const products = getProductsReport(db, '2025-12-01', '2025-12-07');
    const product = products.items.find((item) => item.product_id === 1)!;
    expect(product.profit_kop).toBe(-9223372036854775808);
    expect(typeof product.margin_pct).toBe('number');
    expect(Number.isFinite(product.margin_pct)).toBe(true);
  });

  it('createSale возвращает DTO 9.10 и пересчитывает FIFO', () => {
    const created = createSale(db, {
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
    });

    expect(created.recalculated).toBe(true);
    expect(created.expenses).toEqual({
      commission_kop: 12000,
      logistics_kop: 5000,
      advertising_kop: 3000,
      total_kop: 20000,
    });
    expect(created.allocations).toHaveLength(1);
    expect(created.allocations[0]).toMatchObject({
      stock_lot_id: 3,
      lot_date: '2025-12-04',
      quantity: 1,
      unit_cost_kop: 60000,
      cost_kop: 60000,
    });
    expect(created.totals).toEqual({
      revenue_kop: 120000,
      cost_kop: 60000,
      expenses_kop: 20000,
      profit_kop: 40000,
      margin_pct: 33.33,
    });
  });
});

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
