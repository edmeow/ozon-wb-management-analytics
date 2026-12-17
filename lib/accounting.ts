import type Database from 'better-sqlite3';

class InsufficientStockError extends Error {
  constructor(
    readonly productId: number,
    readonly date: string,
    readonly required: number,
    readonly available: number,
  ) {
    super(
      `Недостаточно остатка товара с id ${productId} на ${date}: требуется ${required} шт, доступно ${available} шт`,
    );
    this.name = 'InsufficientStockError';
  }
}

interface SaleLineRow {
  sale_line_id: number;
  product_id: number;
  quantity: number;
  occurred_at: string;
}

interface LotRow {
  id: number;
  lot_date: string;
  quantity_received: number;
  unit_cost_kop: number;
}

export function recalculateFifo(db: Database.Database): void {
  db.exec('DELETE FROM fifo_allocations');
  const lines = db.prepare(`
    SELECT sl.id AS sale_line_id, sl.product_id, sl.quantity, s.occurred_at
    FROM sale_lines sl
    JOIN sales s ON s.id = sl.sale_id
    ORDER BY s.occurred_at ASC, s.id ASC, sl.id ASC
  `).all() as SaleLineRow[];

  for (const line of lines) {
    let need = line.quantity;
    const lots = db.prepare(`
      SELECT l.id, l.lot_date, l.quantity_received, l.unit_cost_kop
      FROM stock_lots l
      WHERE l.product_id = ? AND l.lot_date <= ?
      ORDER BY l.lot_date ASC, l.id ASC
    `).all(line.product_id, line.occurred_at) as LotRow[];

    for (const lot of lots) {
      if (need === 0) break;
      const { used } = db.prepare(`
        SELECT COALESCE(SUM(quantity), 0) AS used
        FROM fifo_allocations WHERE stock_lot_id = ?
      `).get(lot.id) as { used: number };
      const available = lot.quantity_received - used;
      if (available <= 0) continue;
      const take = Math.min(available, need);
      db.prepare(`
        INSERT INTO fifo_allocations (sale_line_id, stock_lot_id, quantity, unit_cost_kop)
        VALUES (?, ?, ?, ?)
      `).run(line.sale_line_id, lot.id, take, lot.unit_cost_kop);
      need -= take;
    }
    if (need > 0) {
      throw new InsufficientStockError(line.product_id, line.occurred_at, line.quantity, line.quantity - need);
    }
  }
}
