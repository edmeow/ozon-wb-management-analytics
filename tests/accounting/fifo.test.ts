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
  getDashboardSnapshot,
  getMarketplacesReport,
  getProductsReport,
  getSaleDetails,
  getSales,
  getReceipts,
  getStock,
} from '@/lib/accounting';
import { InsufficientStockError } from '@/lib/validation';
import { createTestDb } from '../helpers';
import {
  catchError,
  getCounts,
  getSaleAllocations,
} from './helpers';

describe('FIFO и операции', () => {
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
