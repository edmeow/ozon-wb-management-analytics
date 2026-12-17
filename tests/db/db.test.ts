import { describe, expect, it } from 'vitest';
import { initDb, resetDb } from '@/lib/db';
import { createTestDb } from '../helpers';

describe('База данных и seed', () => {
  it('загружает seed и пересчитывает FIFO идемпотентно', () => {
    const db = createTestDb();
    const counts = () => Object.fromEntries(
      ['products', 'receipts', 'stock_lots', 'sales', 'sale_lines', 'expenses', 'fifo_allocations'].map(
        (t) => [t, (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n],
      ),
    );
    expect(counts()).toEqual({ products: 2, receipts: 3, stock_lots: 3, sales: 3, sale_lines: 3, expenses: 3, fifo_allocations: 4 });
    initDb(db);
    expect(counts().products).toBe(2);
    expect(counts().fifo_allocations).toBe(4);
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1);
    db.close();
  });

  it('назначает детерминированные id seed-строк при сохранённых sqlite_sequence', () => {
    const db = createTestDb();
    db.exec(`
      DELETE FROM fifo_allocations;
      DELETE FROM expenses;
      DELETE FROM sale_lines;
      DELETE FROM sales;
      DELETE FROM stock_lots;
      DELETE FROM receipts;
      DELETE FROM products;
      UPDATE sqlite_sequence SET seq = 100;
    `);
    initDb(db);

    const ids = (table: string) =>
      (db.prepare(`SELECT id FROM ${table} ORDER BY id`).all() as { id: number }[]).map((row) => row.id);
    expect(ids('products')).toEqual([1, 2]);
    expect(ids('receipts')).toEqual([1, 2, 3]);
    expect(ids('stock_lots')).toEqual([1, 2, 3]);
    expect(ids('sales')).toEqual([1, 2, 3]);
    expect(ids('sale_lines')).toEqual([1, 2, 3]);
    expect(ids('expenses')).toEqual([1, 2, 3]);

    const lots = db.prepare('SELECT id, receipt_id FROM stock_lots ORDER BY id').all();
    expect(lots).toEqual([
      { id: 1, receipt_id: 1 },
      { id: 2, receipt_id: 2 },
      { id: 3, receipt_id: 3 },
    ]);
    const saleLines = db.prepare('SELECT id, sale_id FROM sale_lines ORDER BY id').all();
    expect(saleLines).toEqual([
      { id: 1, sale_id: 1 },
      { id: 2, sale_id: 2 },
      { id: 3, sale_id: 3 },
    ]);
    const expenses = db.prepare('SELECT id, sale_id FROM expenses ORDER BY id').all();
    expect(expenses).toEqual([
      { id: 1, sale_id: 1 },
      { id: 2, sale_id: 2 },
      { id: 3, sale_id: 3 },
    ]);
    const allocations = db.prepare(`
      SELECT sale_line_id, stock_lot_id, quantity, unit_cost_kop, cost_kop
      FROM fifo_allocations ORDER BY sale_line_id, stock_lot_id
    `).all();
    expect(allocations).toEqual([
      { sale_line_id: 1, stock_lot_id: 1, quantity: 1, unit_cost_kop: 80000, cost_kop: 80000 },
      { sale_line_id: 1, stock_lot_id: 2, quantity: 1, unit_cost_kop: 100000, cost_kop: 100000 },
      { sale_line_id: 2, stock_lot_id: 2, quantity: 1, unit_cost_kop: 100000, cost_kop: 100000 },
      { sale_line_id: 3, stock_lot_id: 3, quantity: 2, unit_cost_kop: 60000, cost_kop: 120000 },
    ]);
    db.close();
  });

  it('resetDb очищает изменения и возвращает seed и период', () => {
    const db = createTestDb();
    db.prepare("INSERT INTO products (internal_sku, name, unit) VALUES ('C', 'Товар В', 'шт')").run();
    const result = resetDb(db);
    expect(result.seeded).toEqual({ products: 2, receipts: 3, stock_lots: 3, sales: 3, sale_lines: 3, expenses: 3, fifo_allocations: 4 });
    expect(result.period).toEqual({ from: '2025-12-01', to: '2025-12-07' });
    expect((db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number }).n).toBe(2);
    db.close();
  });
});
