import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { recalculateFifo } from './accounting';
import type { Period, SeedCounts } from './types';

interface SeedProduct {
  id: number;
  internal_sku: string;
  name: string;
  unit: string;
}

interface SeedReceipt {
  id: number;
  receipt_number: string | null;
  supplier: string | null;
  occurred_at: string;
  product_id: number;
  quantity: number;
  unit_cost_kop: number;
}

interface SeedSale {
  id: number;
  marketplace: 'ozon' | 'wb';
  sale_number: string | null;
  occurred_at: string;
  product_id: number;
  quantity: number;
  unit_price_kop: number;
  expenses: {
    commission_kop: number;
    logistics_kop: number;
    advertising_kop: number;
  };
}

interface SeedData {
  products: SeedProduct[];
  receipts: SeedReceipt[];
  sales: SeedSale[];
}

interface GlobalWithDb {
  __expimDb?: Database.Database;
}

const SCHEMA_PATH = path.join(process.cwd(), 'lib', 'schema.sql');
const SEED_PATH = path.join(process.cwd(), 'data', 'seed.json');

function readSchema(): string {
  return fs.readFileSync(SCHEMA_PATH, 'utf8');
}

function readSeed(): SeedData {
  return JSON.parse(fs.readFileSync(SEED_PATH, 'utf8')) as SeedData;
}

function insertSeed(db: Database.Database): void {
  const seed = readSeed();

  const insertProduct = db.prepare(`
    INSERT INTO products (id, internal_sku, name, unit) VALUES (?, ?, ?, ?)
  `);
  for (const product of seed.products) {
    insertProduct.run(product.id, product.internal_sku, product.name, product.unit);
  }

  const insertReceipt = db.prepare(`
    INSERT INTO receipts (id, receipt_number, supplier, occurred_at) VALUES (?, ?, ?, ?)
  `);
  const insertLot = db.prepare(`
    INSERT INTO stock_lots (id, receipt_id, product_id, lot_date, quantity_received, unit_cost_kop)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  seed.receipts.forEach((receipt, index) => {
    const lotId = index + 1;
    insertReceipt.run(receipt.id, receipt.receipt_number, receipt.supplier, receipt.occurred_at);
    insertLot.run(
      lotId,
      receipt.id,
      receipt.product_id,
      receipt.occurred_at,
      receipt.quantity,
      receipt.unit_cost_kop,
    );
  });

  const insertSale = db.prepare(`
    INSERT INTO sales (id, marketplace, sale_number, occurred_at) VALUES (?, ?, ?, ?)
  `);
  const insertSaleLine = db.prepare(`
    INSERT INTO sale_lines (id, sale_id, product_id, quantity, unit_price_kop) VALUES (?, ?, ?, ?, ?)
  `);
  const insertExpenses = db.prepare(`
    INSERT INTO expenses (id, sale_id, commission_kop, logistics_kop, advertising_kop)
    VALUES (?, ?, ?, ?, ?)
  `);
  seed.sales.forEach((sale, index) => {
    const saleLineId = index + 1;
    insertSale.run(sale.id, sale.marketplace, sale.sale_number, sale.occurred_at);
    insertSaleLine.run(saleLineId, sale.id, sale.product_id, sale.quantity, sale.unit_price_kop);
    insertExpenses.run(
      saleLineId,
      sale.id,
      sale.expenses.commission_kop,
      sale.expenses.logistics_kop,
      sale.expenses.advertising_kop,
    );
  });

  recalculateFifo(db);
}

function getCounts(db: Database.Database): SeedCounts {
  const count = (table: string): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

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

function getPeriod(db: Database.Database): Period {
  const row = db.prepare(`
    SELECT MIN(occurred_at) AS from_date, MAX(occurred_at) AS to_date
    FROM (
      SELECT occurred_at FROM receipts
      UNION ALL
      SELECT occurred_at FROM sales
    )
  `).get() as { from_date: string | null; to_date: string | null };

  return { from: row.from_date, to: row.to_date };
}

export function seedDb(db: Database.Database): SeedCounts {
  const run = db.transaction(() => {
    insertSeed(db);
    return getCounts(db);
  });
  return run.immediate();
}

export function initDb(db: Database.Database): void {
  db.exec(readSchema());
  const run = db.transaction(() => {
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number };
    if (n === 0) {
      insertSeed(db);
    }
  });
  run.immediate();
}

export function createDb(dbPath: string): Database.Database {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  try {
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    if (dbPath !== ':memory:') {
      db.pragma('journal_mode = WAL');
    }
    initDb(db);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

export function resetDb(db: Database.Database): { seeded: SeedCounts; period: Period } {
  const run = db.transaction(() => {
    db.exec(`
      DELETE FROM fifo_allocations;
      DELETE FROM expenses;
      DELETE FROM sale_lines;
      DELETE FROM sales;
      DELETE FROM stock_lots;
      DELETE FROM receipts;
      DELETE FROM products;
      DELETE FROM sqlite_sequence;
    `);
    insertSeed(db);
    return { seeded: getCounts(db), period: getPeriod(db) };
  });
  return run.immediate();
}

export function getDb(): Database.Database {
  const g = globalThis as GlobalWithDb;
  if (!g.__expimDb) {
    const dbPath = process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'app.db');
    g.__expimDb = createDb(dbPath);
  }
  return g.__expimDb;
}

export function setDbForTests(db: Database.Database | null): void {
  const g = globalThis as GlobalWithDb;
  if (db === null) {
    delete g.__expimDb;
  } else {
    g.__expimDb = db;
  }
}
