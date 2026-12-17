import type Database from 'better-sqlite3';

export function get(path: string): Request {
  return new Request(`http://localhost${path}`);
}

export function post(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function tableCounts(db: Database.Database): Record<string, number> {
  const count = (table: string): number =>
    (
      db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as {
        n: number;
      }
    ).n;
  return {
    products: count('products'),
    receipts: count('receipts'),
    stock_lots: count('stock_lots'),
    sales: count('sales'),
    sale_lines: count('sale_lines'),
    expenses: count('expenses'),
    fifo_allocations: count('fifo_allocations'),
  };
}

export async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

export const SEED_COUNTS = {
  products: 2,
  receipts: 3,
  stock_lots: 3,
  sales: 3,
  sale_lines: 3,
  expenses: 3,
  fifo_allocations: 4,
};
