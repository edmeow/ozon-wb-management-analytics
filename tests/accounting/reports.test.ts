import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  calcMarginPct,
  createReceipt,
  createSale,
  getDashboard,
  getMarketplacesReport,
  getProductsReport,
  getSaleDetails,
  getSales,
  getReceipts,
  getStock,
} from '@/lib/accounting';
import { MAX_KOP } from '@/lib/validation';
import { createTestDb } from '../helpers';

describe('Отчёты и метрики', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.close();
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

});
