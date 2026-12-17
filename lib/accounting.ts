import type Database from 'better-sqlite3';
import {
  InsufficientStockError,
  MAX_AGGREGATE_TOTAL,
  ProductNotFoundError,
  ValidationError,
  createReceiptSchema,
  createSaleSchema,
} from './validation';
import type { CreateReceiptInput, CreateSaleInput } from './validation';
import type {
  DashboardResponse,
  InitialDashboardData,
  Marketplace,
  MarketplacesResponse,
  Period,
  ProductReportItem,
  ProductsResponse,
  ReceiptCreateResponse,
  ReceiptItem,
  ReceiptsResponse,
  SaleCreateResponse,
  SaleDetailsAllocation,
  SaleDetailsResponse,
  SaleItem,
  SalesResponse,
  StockItem,
  StockResponse,
} from './types';

export function calcMarginPct(revenueKop: number, profitKop: number): number | null {
  if (revenueKop <= 0) return null;

  if (
    revenueKop <= MAX_AGGREGATE_TOTAL &&
    Math.abs(profitKop) <= MAX_AGGREGATE_TOTAL
  ) {
    const numerator = BigInt(profitKop) * 10000n;
    const denominator = BigInt(revenueKop);
    const rounded =
      numerator >= 0n
        ? (2n * numerator + denominator) / (2n * denominator)
        : -(
            (-(2n * numerator + denominator) + 2n * denominator - 1n) /
            (2n * denominator)
          );
    return Number(rounded) / 100;
  }

  const legacy = Number((profitKop * 100.0 / revenueKop).toFixed(2));
  return Object.is(legacy, -0) ? 0 : legacy;
}

interface SaleLineRow {
  sale_line_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  occurred_at: string;
}

interface LotRow {
  id: number;
  quantity_received: number;
  unit_cost_kop: number;
}

export function recalculateFifo(db: Database.Database): void {
  db.exec('DELETE FROM fifo_allocations');

  const lines = db
    .prepare(
      `
      SELECT
        sl.id AS sale_line_id,
        sl.product_id,
        pr.name AS product_name,
        sl.quantity,
        s.occurred_at
      FROM sale_lines sl
      JOIN sales s ON s.id = sl.sale_id
      JOIN products pr ON pr.id = sl.product_id
      ORDER BY s.occurred_at ASC, s.id ASC, sl.id ASC
      `,
    )
    .all() as SaleLineRow[];

  const lotsStmt = db.prepare(`
    SELECT l.id, l.quantity_received, l.unit_cost_kop
    FROM stock_lots l
    WHERE l.product_id = ? AND l.lot_date <= ?
    ORDER BY l.lot_date ASC, l.id ASC
  `);
  const insertStmt = db.prepare(`
    INSERT INTO fifo_allocations (sale_line_id, stock_lot_id, quantity, unit_cost_kop)
    VALUES (?, ?, ?, ?)
  `);

  const remainingByLot = new Map<number, number>();

  for (const line of lines) {
    let need = line.quantity;
    const lots = lotsStmt.all(line.product_id, line.occurred_at) as LotRow[];

    for (const lot of lots) {
      if (need === 0) break;
      let available = remainingByLot.get(lot.id);
      if (available === undefined) {
        available = lot.quantity_received;
        remainingByLot.set(lot.id, available);
      }
      if (available <= 0) continue;

      const take = Math.min(available, need);
      insertStmt.run(line.sale_line_id, lot.id, take, lot.unit_cost_kop);
      remainingByLot.set(lot.id, available - take);
      need -= take;
    }

    if (need > 0) {
      throw new InsufficientStockError(
        line.product_id,
        line.product_name,
        line.occurred_at,
        line.quantity,
        line.quantity - need,
      );
    }
  }

  assertAggregateRange(db);
}

function assertAggregateRange(db: Database.Database): void {
  let revenue = 0n;
  let quantityTotal = 0n;
  const saleLineRows = db
    .prepare(
      `
      SELECT CAST(quantity AS TEXT) AS quantity, CAST(unit_price_kop AS TEXT) AS unit_price_kop
      FROM sale_lines
      `,
    )
    .all() as Array<Record<'quantity' | 'unit_price_kop', string>>;
  for (const row of saleLineRows) {
    const quantity = BigInt(row.quantity);
    revenue += quantity * BigInt(row.unit_price_kop);
    quantityTotal += quantity;
  }

  let cost = 0n;
  const allocationRows = db
    .prepare(
      `
      SELECT
        CAST(quantity AS TEXT) AS quantity,
        CAST(unit_cost_kop AS TEXT) AS unit_cost_kop
      FROM fifo_allocations
      `,
    )
    .all() as Array<Record<'quantity' | 'unit_cost_kop', string>>;
  for (const row of allocationRows) {
    cost += BigInt(row.quantity) * BigInt(row.unit_cost_kop);
  }

  let expenses = 0n;
  const expenseRows = db
    .prepare(
      `
      SELECT
        CAST(commission_kop AS TEXT) AS commission_kop,
        CAST(logistics_kop AS TEXT) AS logistics_kop,
        CAST(advertising_kop AS TEXT) AS advertising_kop
      FROM expenses
      `,
    )
    .all() as Array<Record<'commission_kop' | 'logistics_kop' | 'advertising_kop', string>>;
  for (const row of expenseRows) {
    expenses +=
      BigInt(row.commission_kop) +
      BigInt(row.logistics_kop) +
      BigInt(row.advertising_kop);
  }

  let stockValueUpperBound = 0n;
  const lotRows = db
    .prepare(
      `
      SELECT
        CAST(quantity_received AS TEXT) AS quantity_received,
        CAST(unit_cost_kop AS TEXT) AS unit_cost_kop
      FROM stock_lots
      `,
    )
    .all() as Array<Record<'quantity_received' | 'unit_cost_kop', string>>;
  for (const row of lotRows) {
    const quantityReceived = BigInt(row.quantity_received);
    stockValueUpperBound += quantityReceived * BigInt(row.unit_cost_kop);
    quantityTotal += quantityReceived;
  }

  const total = revenue + cost + expenses + stockValueUpperBound + quantityTotal;
  if (total > BigInt(MAX_AGGREGATE_TOTAL)) {
    throw new ValidationError([
      {
        path: 'body',
        message: 'Суммы и количества операций превышают поддерживаемый диапазон',
      },
    ]);
  }
}

function getLastOperationDate(db: Database.Database): string | null {
  const row = db
    .prepare(
      `
      SELECT MAX(occurred_at) AS date
      FROM (
        SELECT occurred_at FROM receipts
        UNION ALL
        SELECT occurred_at FROM sales
      )
      `,
    )
    .get() as { date: string | null };
  return row.date;
}

function optionalPeriod(from?: string, to?: string): { from: string; to: string } | null {
  const hasFrom = from !== undefined && from !== null;
  const hasTo = to !== undefined && to !== null;
  if (!hasFrom && !hasTo) return null;
  if (!hasFrom || !hasTo) {
    throw new ValidationError([
      {
        path: hasFrom ? 'to' : 'from',
        message: 'Параметры from и to должны передаваться вместе',
      },
    ]);
  }
  if (from! > to!) {
    throw new ValidationError([
      { path: 'to', message: 'Дата from не может быть позже даты to' },
    ]);
  }
  return { from: from!, to: to! };
}

function resolvePeriod(db: Database.Database, from?: string, to?: string): Period {
  const explicit = optionalPeriod(from, to);
  if (explicit) return explicit;

  const row = db
    .prepare(
      `
      SELECT MIN(occurred_at) AS from_date, MAX(occurred_at) AS to_date
      FROM (
        SELECT occurred_at FROM receipts
        UNION ALL
        SELECT occurred_at FROM sales
      )
      `,
    )
    .get() as { from_date: string | null; to_date: string | null };
  return { from: row.from_date, to: row.to_date };
}

interface StockItemRow {
  product_id: number;
  internal_sku: string;
  product_name: string;
  lot_id: number;
  lot_date: string;
  quantity_received: number;
  quantity_used: number;
  unit_cost_kop: number;
}

function queryStockItems(db: Database.Database, date: string): StockItem[] {
  const rows = db
    .prepare(
      `
      SELECT
        pr.id AS product_id,
        pr.internal_sku,
        pr.name AS product_name,
        l.id AS lot_id,
        l.lot_date,
        l.quantity_received,
        COALESCE((
          SELECT SUM(fa.quantity)
          FROM fifo_allocations fa
          JOIN sale_lines sl ON sl.id = fa.sale_line_id
          JOIN sales s ON s.id = sl.sale_id
          WHERE fa.stock_lot_id = l.id
            AND s.occurred_at <= ?
        ), 0) AS quantity_used,
        l.unit_cost_kop
      FROM stock_lots l
      JOIN products pr ON pr.id = l.product_id
      WHERE l.lot_date <= ?
      ORDER BY pr.id ASC, l.lot_date ASC, l.id ASC
      `,
    )
    .all(date, date) as StockItemRow[];

  return rows.map((row) => {
    const quantityRemaining = row.quantity_received - row.quantity_used;
    return {
      product_id: row.product_id,
      internal_sku: row.internal_sku,
      product_name: row.product_name,
      lot_id: row.lot_id,
      lot_date: row.lot_date,
      quantity_received: row.quantity_received,
      quantity_used: row.quantity_used,
      quantity_remaining: quantityRemaining,
      unit_cost_kop: row.unit_cost_kop,
      value_kop: quantityRemaining * row.unit_cost_kop,
    };
  });
}

export function getStock(db: Database.Database, date?: string): StockResponse {
  const effectiveDate = date ?? getLastOperationDate(db);
  if (effectiveDate === null) {
    return {
      date: null,
      items: [],
      totals: { quantity_remaining: 0, value_kop: 0 },
    };
  }

  const items = queryStockItems(db, effectiveDate);
  const totals = items.reduce(
    (acc, item) => ({
      quantity_remaining: acc.quantity_remaining + item.quantity_remaining,
      value_kop: acc.value_kop + item.value_kop,
    }),
    { quantity_remaining: 0, value_kop: 0 },
  );

  return { date: effectiveDate, items, totals };
}

interface DashboardMetricsRow {
  revenue_kop: number;
  cost_kop: number;
  commission_kop: number;
  logistics_kop: number;
  advertising_kop: number;
}

export function getDashboard(
  db: Database.Database,
  from?: string,
  to?: string,
): DashboardResponse {
  const period = resolvePeriod(db, from, to);

  if (period.from === null || period.to === null) {
    return {
      period,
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
    };
  }

  const metrics = db
    .prepare(
      `
      WITH sale_metrics AS (
        SELECT
          s.id AS sale_id,
          SUM(sl.quantity * sl.unit_price_kop) AS revenue_kop,
          COALESCE(SUM((
            SELECT COALESCE(SUM(fa.cost_kop), 0)
            FROM fifo_allocations fa
            WHERE fa.sale_line_id = sl.id
          )), 0) AS cost_kop
        FROM sales s
        JOIN sale_lines sl ON sl.sale_id = s.id
        WHERE s.occurred_at >= ? AND s.occurred_at <= ?
        GROUP BY s.id
      )
      SELECT
        COALESCE(SUM(sm.revenue_kop), 0) AS revenue_kop,
        COALESCE(SUM(sm.cost_kop), 0) AS cost_kop,
        COALESCE(SUM(e.commission_kop), 0) AS commission_kop,
        COALESCE(SUM(e.logistics_kop), 0) AS logistics_kop,
        COALESCE(SUM(e.advertising_kop), 0) AS advertising_kop
      FROM sale_metrics sm
      LEFT JOIN expenses e ON e.sale_id = sm.sale_id
      `,
    )
    .get(period.from, period.to) as DashboardMetricsRow;

  const expenses_kop =
    metrics.commission_kop + metrics.logistics_kop + metrics.advertising_kop;
  const profit_kop = metrics.revenue_kop - metrics.cost_kop - expenses_kop;
  const stock = getStock(db, period.to);

  return {
    period,
    revenue_kop: metrics.revenue_kop,
    cost_kop: metrics.cost_kop,
    expenses_kop,
    expenses_breakdown: {
      commission_kop: metrics.commission_kop,
      logistics_kop: metrics.logistics_kop,
      advertising_kop: metrics.advertising_kop,
    },
    profit_kop,
    margin_pct: calcMarginPct(metrics.revenue_kop, profit_kop),
    stock: {
      as_of: period.to,
      quantity: stock.totals.quantity_remaining,
      value_kop: stock.totals.value_kop,
    },
  };
}

export function getDashboardSnapshot(
  db: Database.Database,
  from?: string | null,
  to?: string | null,
  stockDate?: string | null,
): InitialDashboardData {
  const run = db.transaction((): InitialDashboardData => {
    const dashboard = getDashboard(db, from ?? undefined, to ?? undefined);
    const periodFrom = dashboard.period.from ?? undefined;
    const periodTo = dashboard.period.to ?? undefined;
    return {
      dashboard,
      products: getProductsReport(db, periodFrom, periodTo),
      marketplaces: getMarketplacesReport(db, periodFrom, periodTo),
      receipts: getReceipts(db, periodFrom, periodTo),
      sales: getSales(db, periodFrom, periodTo),
      stock: getStock(db, stockDate ?? periodTo),
    };
  });
  return run();
}

interface ProductMetricsRow {
  product_id: number;
  internal_sku: string;
  name: string;
  quantity_sold: number;
  revenue_kop: number;
  cost_kop: number;
  expenses_kop: number;
}

export function getProductsReport(
  db: Database.Database,
  from?: string,
  to?: string,
): ProductsResponse {
  const period = resolvePeriod(db, from, to);

  const rows =
    period.from !== null && period.to !== null
      ? (db
          .prepare(
            `
            WITH period_sales AS (
              SELECT
                sl.product_id,
                sl.quantity,
                sl.quantity * sl.unit_price_kop AS revenue_kop,
                COALESCE((
                  SELECT SUM(fa.cost_kop)
                  FROM fifo_allocations fa
                  WHERE fa.sale_line_id = sl.id
                ), 0) AS cost_kop,
                COALESCE((
                  SELECT e.commission_kop + e.logistics_kop + e.advertising_kop
                  FROM expenses e
                  WHERE e.sale_id = s.id
                ), 0) AS expenses_kop
              FROM sales s
              JOIN sale_lines sl ON sl.sale_id = s.id
              WHERE s.occurred_at >= ? AND s.occurred_at <= ?
            ),
            product_metrics AS (
              SELECT
                product_id,
                SUM(quantity) AS quantity_sold,
                SUM(revenue_kop) AS revenue_kop,
                SUM(cost_kop) AS cost_kop,
                SUM(expenses_kop) AS expenses_kop
              FROM period_sales
              GROUP BY product_id
            )
            SELECT
              pr.id AS product_id,
              pr.internal_sku,
              pr.name,
              COALESCE(pm.quantity_sold, 0) AS quantity_sold,
              COALESCE(pm.revenue_kop, 0) AS revenue_kop,
              COALESCE(pm.cost_kop, 0) AS cost_kop,
              COALESCE(pm.expenses_kop, 0) AS expenses_kop
            FROM products pr
            LEFT JOIN product_metrics pm ON pm.product_id = pr.id
            ORDER BY pr.id ASC
            `,
          )
          .all(period.from, period.to) as ProductMetricsRow[])
      : (db
          .prepare(
            `
            SELECT
              id AS product_id,
              internal_sku,
              name,
              0 AS quantity_sold,
              0 AS revenue_kop,
              0 AS cost_kop,
              0 AS expenses_kop
            FROM products
            ORDER BY id ASC
            `,
          )
          .all() as ProductMetricsRow[]);

  const stockByProduct = new Map<number, { quantity: number; value: number }>();
  if (period.to !== null) {
    for (const item of queryStockItems(db, period.to)) {
      const current = stockByProduct.get(item.product_id) ?? { quantity: 0, value: 0 };
      current.quantity += item.quantity_remaining;
      current.value += item.value_kop;
      stockByProduct.set(item.product_id, current);
    }
  }

  const items: ProductReportItem[] = rows.map((row) => {
    const profit_kop = row.revenue_kop - row.cost_kop - row.expenses_kop;
    const stock = stockByProduct.get(row.product_id) ?? { quantity: 0, value: 0 };
    return {
      product_id: row.product_id,
      internal_sku: row.internal_sku,
      name: row.name,
      quantity_sold: row.quantity_sold,
      revenue_kop: row.revenue_kop,
      cost_kop: row.cost_kop,
      expenses_kop: row.expenses_kop,
      profit_kop,
      margin_pct: calcMarginPct(row.revenue_kop, profit_kop),
      stock_quantity: stock.quantity,
      stock_value_kop: stock.value,
    };
  });

  return { period, items };
}

interface MarketplaceMetricsRow {
  marketplace: Marketplace;
  revenue_kop: number;
  cost_kop: number;
  expenses_kop: number;
}

export function getMarketplacesReport(
  db: Database.Database,
  from?: string,
  to?: string,
): MarketplacesResponse {
  const period = resolvePeriod(db, from, to);
  if (period.from === null || period.to === null) {
    return { period, items: [] };
  }

  const rows = db
    .prepare(
      `
      SELECT
        s.marketplace AS marketplace,
        SUM(sl.quantity * sl.unit_price_kop) AS revenue_kop,
        SUM(COALESCE((
          SELECT SUM(fa.cost_kop)
          FROM fifo_allocations fa
          WHERE fa.sale_line_id = sl.id
        ), 0)) AS cost_kop,
        SUM(COALESCE((
          SELECT e.commission_kop + e.logistics_kop + e.advertising_kop
          FROM expenses e
          WHERE e.sale_id = s.id
        ), 0)) AS expenses_kop
      FROM sales s
      JOIN sale_lines sl ON sl.sale_id = s.id
      WHERE s.occurred_at >= ? AND s.occurred_at <= ?
      GROUP BY s.marketplace
      ORDER BY s.marketplace ASC
      `,
    )
    .all(period.from, period.to) as MarketplaceMetricsRow[];

  return {
    period,
    items: rows.map((row) => {
      const profit_kop = row.revenue_kop - row.cost_kop - row.expenses_kop;
      return {
        marketplace: row.marketplace,
        revenue_kop: row.revenue_kop,
        cost_kop: row.cost_kop,
        expenses_kop: row.expenses_kop,
        profit_kop,
        margin_pct: calcMarginPct(row.revenue_kop, profit_kop),
      };
    }),
  };
}

export function getReceipts(
  db: Database.Database,
  from?: string,
  to?: string,
): ReceiptsResponse {
  const range = optionalPeriod(from, to);
  const select = `
    SELECT
      r.id,
      r.receipt_number,
      r.supplier,
      r.occurred_at,
      l.product_id,
      pr.name AS product_name,
      l.id AS lot_id,
      l.lot_date,
      l.quantity_received AS quantity,
      l.unit_cost_kop,
      l.quantity_received * l.unit_cost_kop AS total_cost_kop
    FROM receipts r
    JOIN stock_lots l ON l.receipt_id = r.id
    JOIN products pr ON pr.id = l.product_id
  `;

  const rows = range
    ? db
        .prepare(
          `${select}
          WHERE r.occurred_at >= ? AND r.occurred_at <= ?
          ORDER BY r.occurred_at DESC, r.id DESC`,
        )
        .all(range.from, range.to)
    : db
        .prepare(`${select} ORDER BY r.occurred_at DESC, r.id DESC`)
        .all();

  return { items: rows as ReceiptItem[] };
}

interface SaleRow {
  id: number;
  marketplace: Marketplace;
  sale_number: string | null;
  occurred_at: string;
  sale_line_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  unit_price_kop: number;
  revenue_kop: number;
  cost_kop: number;
  expenses_kop: number;
}

export function getSales(
  db: Database.Database,
  from?: string,
  to?: string,
): SalesResponse {
  const range = optionalPeriod(from, to);
  const select = `
    SELECT
      s.id,
      s.marketplace,
      s.sale_number,
      s.occurred_at,
      sl.id AS sale_line_id,
      sl.product_id,
      pr.name AS product_name,
      sl.quantity,
      sl.unit_price_kop,
      sl.quantity * sl.unit_price_kop AS revenue_kop,
      COALESCE((
        SELECT SUM(fa.cost_kop)
        FROM fifo_allocations fa
        WHERE fa.sale_line_id = sl.id
      ), 0) AS cost_kop,
      COALESCE((
        SELECT e.commission_kop + e.logistics_kop + e.advertising_kop
        FROM expenses e
        WHERE e.sale_id = s.id
      ), 0) AS expenses_kop
    FROM sales s
    JOIN sale_lines sl ON sl.sale_id = s.id
    JOIN products pr ON pr.id = sl.product_id
  `;

  const rows = (
    range
      ? db
          .prepare(
            `${select}
            WHERE s.occurred_at >= ? AND s.occurred_at <= ?
            ORDER BY s.occurred_at DESC, s.id DESC`,
          )
          .all(range.from, range.to)
      : db
          .prepare(`${select} ORDER BY s.occurred_at DESC, s.id DESC`)
          .all()
  ) as SaleRow[];

  const items: SaleItem[] = rows.map((row) => {
    const profit_kop = row.revenue_kop - row.cost_kop - row.expenses_kop;
    return {
      id: row.id,
      marketplace: row.marketplace,
      sale_number: row.sale_number,
      occurred_at: row.occurred_at,
      sale_line_id: row.sale_line_id,
      product_id: row.product_id,
      product_name: row.product_name,
      quantity: row.quantity,
      unit_price_kop: row.unit_price_kop,
      revenue_kop: row.revenue_kop,
      cost_kop: row.cost_kop,
      expenses_kop: row.expenses_kop,
      profit_kop,
      margin_pct: calcMarginPct(row.revenue_kop, profit_kop),
    };
  });

  return { items };
}

interface SaleDetailsRow {
  sale_id: number;
  marketplace: Marketplace;
  sale_number: string | null;
  occurred_at: string;
  line_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  unit_price_kop: number;
  commission_kop: number | null;
  logistics_kop: number | null;
  advertising_kop: number | null;
}

const ALLOCATIONS_SELECT = `
  SELECT
    fa.id,
    fa.stock_lot_id,
    l.lot_date,
    fa.quantity,
    fa.unit_cost_kop,
    fa.cost_kop
  FROM fifo_allocations fa
  JOIN stock_lots l ON l.id = fa.stock_lot_id
  WHERE fa.sale_line_id = ?
  ORDER BY fa.id ASC
`;

export function getSaleDetails(
  db: Database.Database,
  saleId: number,
): SaleDetailsResponse | null {
  const row = db
    .prepare(
      `
      SELECT
        s.id AS sale_id,
        s.marketplace,
        s.sale_number,
        s.occurred_at,
        sl.id AS line_id,
        sl.product_id,
        pr.name AS product_name,
        sl.quantity,
        sl.unit_price_kop,
        e.commission_kop,
        e.logistics_kop,
        e.advertising_kop
      FROM sales s
      JOIN sale_lines sl ON sl.sale_id = s.id
      JOIN products pr ON pr.id = sl.product_id
      LEFT JOIN expenses e ON e.sale_id = s.id
      WHERE s.id = ?
      `,
    )
    .get(saleId) as SaleDetailsRow | undefined;

  if (!row) return null;

  const allocations = db
    .prepare(ALLOCATIONS_SELECT)
    .all(row.line_id) as SaleDetailsAllocation[];

  const commission_kop = row.commission_kop ?? 0;
  const logistics_kop = row.logistics_kop ?? 0;
  const advertising_kop = row.advertising_kop ?? 0;
  const total_kop = commission_kop + logistics_kop + advertising_kop;
  const revenue_kop = row.quantity * row.unit_price_kop;
  const cost_kop = allocations.reduce((sum, allocation) => sum + allocation.cost_kop, 0);
  const profit_kop = revenue_kop - cost_kop - total_kop;

  return {
    sale: {
      id: row.sale_id,
      marketplace: row.marketplace,
      sale_number: row.sale_number,
      occurred_at: row.occurred_at,
    },
    line: {
      id: row.line_id,
      product_id: row.product_id,
      product_name: row.product_name,
      quantity: row.quantity,
      unit_price_kop: row.unit_price_kop,
      revenue_kop,
    },
    allocations,
    expenses: {
      commission_kop,
      logistics_kop,
      advertising_kop,
      total_kop,
    },
    totals: {
      cost_kop,
      profit_kop,
      margin_pct: calcMarginPct(revenue_kop, profit_kop),
    },
  };
}

export function createReceipt(
  db: Database.Database,
  input: CreateReceiptInput,
): ReceiptCreateResponse {
  const parsed = createReceiptSchema.parse(input);
  const run = db.transaction((): ReceiptCreateResponse => {
    const product = db
      .prepare('SELECT id FROM products WHERE id = ?')
      .get(parsed.product_id);
    if (!product) {
      throw new ProductNotFoundError(parsed.product_id);
    }

    const receiptNumber = parsed.receipt_number ?? null;
    const supplier = parsed.supplier ?? null;

    const receiptResult = db
      .prepare(
        'INSERT INTO receipts (receipt_number, supplier, occurred_at) VALUES (?, ?, ?)',
      )
      .run(receiptNumber, supplier, parsed.occurred_at);
    const receiptId = Number(receiptResult.lastInsertRowid);

    const lotResult = db
      .prepare(
        `
        INSERT INTO stock_lots
          (receipt_id, product_id, lot_date, quantity_received, unit_cost_kop)
        VALUES (?, ?, ?, ?, ?)
        `,
      )
      .run(
        receiptId,
        parsed.product_id,
        parsed.occurred_at,
        parsed.quantity,
        parsed.unit_cost_kop,
      );
    const lotId = Number(lotResult.lastInsertRowid);

    recalculateFifo(db);

    return {
      receipt: {
        id: receiptId,
        receipt_number: receiptNumber,
        supplier,
        occurred_at: parsed.occurred_at,
      },
      lot: {
        id: lotId,
        receipt_id: receiptId,
        product_id: parsed.product_id,
        lot_date: parsed.occurred_at,
        quantity_received: parsed.quantity,
        unit_cost_kop: parsed.unit_cost_kop,
      },
      recalculated: true,
    };
  });

  return run.immediate();
}

export function createSale(
  db: Database.Database,
  input: CreateSaleInput,
): SaleCreateResponse {
  const parsed = createSaleSchema.parse(input);
  const run = db.transaction((): SaleCreateResponse => {
    const product = db
      .prepare('SELECT id FROM products WHERE id = ?')
      .get(parsed.product_id);
    if (!product) {
      throw new ProductNotFoundError(parsed.product_id);
    }

    const saleNumber = parsed.sale_number ?? null;

    const saleResult = db
      .prepare('INSERT INTO sales (marketplace, sale_number, occurred_at) VALUES (?, ?, ?)')
      .run(parsed.marketplace, saleNumber, parsed.occurred_at);
    const saleId = Number(saleResult.lastInsertRowid);

    const lineResult = db
      .prepare(
        'INSERT INTO sale_lines (sale_id, product_id, quantity, unit_price_kop) VALUES (?, ?, ?, ?)',
      )
      .run(saleId, parsed.product_id, parsed.quantity, parsed.unit_price_kop);
    const saleLineId = Number(lineResult.lastInsertRowid);

    const { commission_kop, logistics_kop, advertising_kop } = parsed.expenses;

    db.prepare(
      `
      INSERT INTO expenses (sale_id, commission_kop, logistics_kop, advertising_kop)
      VALUES (?, ?, ?, ?)
      `,
    ).run(saleId, commission_kop, logistics_kop, advertising_kop);

    recalculateFifo(db);

    const allocations = db
      .prepare(ALLOCATIONS_SELECT)
      .all(saleLineId) as SaleDetailsAllocation[];

    const expenses_kop = commission_kop + logistics_kop + advertising_kop;
    const revenue_kop = parsed.quantity * parsed.unit_price_kop;
    const cost_kop = allocations.reduce((sum, allocation) => sum + allocation.cost_kop, 0);
    const profit_kop = revenue_kop - cost_kop - expenses_kop;

    return {
      sale: {
        id: saleId,
        marketplace: parsed.marketplace,
        sale_number: saleNumber,
        occurred_at: parsed.occurred_at,
      },
      line: {
        id: saleLineId,
        product_id: parsed.product_id,
        quantity: parsed.quantity,
        unit_price_kop: parsed.unit_price_kop,
      },
      expenses: {
        commission_kop,
        logistics_kop,
        advertising_kop,
        total_kop: expenses_kop,
      },
      allocations,
      totals: {
        revenue_kop,
        cost_kop,
        expenses_kop,
        profit_kop,
        margin_pct: calcMarginPct(revenue_kop, profit_kop),
      },
      recalculated: true,
    };
  });

  return run.immediate();
}
