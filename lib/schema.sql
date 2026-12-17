-- Схема прототипа управленческой аналитики (SQLite).
-- Денежные суммы хранятся в целых копейках (суффикс _kop); даты — TEXT 'YYYY-MM-DD'.

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    internal_sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'шт' CHECK (length(unit) > 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_number TEXT,
    supplier TEXT,
    occurred_at TEXT NOT NULL
        CHECK (occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS receipts_occurred_idx ON receipts (occurred_at);

-- Партия одновременно является строкой поступления: в прототипе одно поступление — одна партия.
CREATE TABLE IF NOT EXISTS stock_lots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_id INTEGER NOT NULL UNIQUE REFERENCES receipts(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    lot_date TEXT NOT NULL
        CHECK (lot_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    quantity_received INTEGER NOT NULL CHECK (quantity_received > 0),
    unit_cost_kop INTEGER NOT NULL CHECK (unit_cost_kop >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS stock_lots_fifo_idx
    ON stock_lots (product_id, lot_date, id);

CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    marketplace TEXT NOT NULL CHECK (marketplace IN ('ozon', 'wb')),
    sale_number TEXT,
    occurred_at TEXT NOT NULL
        CHECK (occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS sales_occurred_idx ON sales (occurred_at);
CREATE INDEX IF NOT EXISTS sales_marketplace_occurred_idx ON sales (marketplace, occurred_at);

-- В прототипе у продажи ровно одна строка (sale_id UNIQUE).
CREATE TABLE IF NOT EXISTS sale_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL UNIQUE REFERENCES sales(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_kop INTEGER NOT NULL CHECK (unit_price_kop >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS sale_lines_product_idx ON sale_lines (product_id);

-- Одна строка расходов на продажу с разбивкой по категориям.
CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL UNIQUE REFERENCES sales(id) ON DELETE CASCADE,
    commission_kop INTEGER NOT NULL DEFAULT 0 CHECK (commission_kop >= 0),
    logistics_kop INTEGER NOT NULL DEFAULT 0 CHECK (logistics_kop >= 0),
    advertising_kop INTEGER NOT NULL DEFAULT 0 CHECK (advertising_kop >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fifo_allocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_line_id INTEGER NOT NULL REFERENCES sale_lines(id) ON DELETE CASCADE,
    stock_lot_id INTEGER NOT NULL REFERENCES stock_lots(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost_kop INTEGER NOT NULL CHECK (unit_cost_kop >= 0),
    cost_kop INTEGER GENERATED ALWAYS AS (quantity * unit_cost_kop) STORED,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (sale_line_id, stock_lot_id)
);

CREATE INDEX IF NOT EXISTS fifo_allocations_stock_lot_idx
    ON fifo_allocations (stock_lot_id);
