import { describe, expect, it } from 'vitest';
import { initDb, resetDb } from '@/lib/db';
import { createTestDb } from './helpers';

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
