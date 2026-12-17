import type Database from 'better-sqlite3';

export function getSaleAllocations(db: Database.Database, saleId: number) {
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

export function getCounts(db: Database.Database) {
  const count = (table: string): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return {
    sales: count('sales'),
    sale_lines: count('sale_lines'),
    expenses: count('expenses'),
    fifo_allocations: count('fifo_allocations'),
  };
}

export function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Ожидалось исключение, но его не произошло');
}
