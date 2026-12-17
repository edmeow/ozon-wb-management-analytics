export type Marketplace = 'ozon' | 'wb';

export interface Period {
  from: string | null;
  to: string | null;
}

export interface ExpensesBreakdown {
  commission_kop: number;
  logistics_kop: number;
  advertising_kop: number;
}

export interface StockSummary {
  as_of: string | null;
  quantity: number;
  value_kop: number;
}

export interface DashboardResponse {
  period: Period;
  revenue_kop: number;
  cost_kop: number;
  expenses_kop: number;
  expenses_breakdown: ExpensesBreakdown;
  profit_kop: number;
  margin_pct: number | null;
  stock: StockSummary;
}

export interface ProductReportItem {
  product_id: number;
  internal_sku: string;
  name: string;
  quantity_sold: number;
  revenue_kop: number;
  cost_kop: number;
  expenses_kop: number;
  profit_kop: number;
  margin_pct: number | null;
  stock_quantity: number;
  stock_value_kop: number;
}

export interface ProductsResponse {
  period: Period;
  items: ProductReportItem[];
}

export interface MarketplaceReportItem {
  marketplace: Marketplace;
  revenue_kop: number;
  cost_kop: number;
  expenses_kop: number;
  profit_kop: number;
  margin_pct: number | null;
}

export interface MarketplacesResponse {
  period: Period;
  items: MarketplaceReportItem[];
}

export interface ReceiptItem {
  id: number;
  receipt_number: string | null;
  supplier: string | null;
  occurred_at: string;
  product_id: number;
  product_name: string;
  lot_id: number;
  lot_date: string;
  quantity: number;
  unit_cost_kop: number;
  total_cost_kop: number;
}

export interface ReceiptsResponse {
  items: ReceiptItem[];
}

export interface SaleItem {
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
  profit_kop: number;
  margin_pct: number | null;
}

export interface SalesResponse {
  items: SaleItem[];
}

export interface StockItem {
  product_id: number;
  internal_sku: string;
  product_name: string;
  lot_id: number;
  lot_date: string;
  quantity_received: number;
  quantity_used: number;
  quantity_remaining: number;
  unit_cost_kop: number;
  value_kop: number;
}

export interface StockResponse {
  date: string | null;
  items: StockItem[];
  totals: {
    quantity_remaining: number;
    value_kop: number;
  };
}

export interface SaleDetailsAllocation {
  id: number;
  stock_lot_id: number;
  lot_date: string;
  quantity: number;
  unit_cost_kop: number;
  cost_kop: number;
}

export interface SaleDetailsResponse {
  sale: {
    id: number;
    marketplace: Marketplace;
    sale_number: string | null;
    occurred_at: string;
  };
  line: {
    id: number;
    product_id: number;
    product_name: string;
    quantity: number;
    unit_price_kop: number;
    revenue_kop: number;
  };
  allocations: SaleDetailsAllocation[];
  expenses: ExpensesBreakdown & { total_kop: number };
  totals: {
    cost_kop: number;
    profit_kop: number;
    margin_pct: number | null;
  };
}

export interface ReceiptCreateResponse {
  receipt: {
    id: number;
    receipt_number: string | null;
    supplier: string | null;
    occurred_at: string;
  };
  lot: {
    id: number;
    receipt_id: number;
    product_id: number;
    lot_date: string;
    quantity_received: number;
    unit_cost_kop: number;
  };
  recalculated: boolean;
}

export interface SaleCreateResponse {
  sale: {
    id: number;
    marketplace: Marketplace;
    sale_number: string | null;
    occurred_at: string;
  };
  line: {
    id: number;
    product_id: number;
    quantity: number;
    unit_price_kop: number;
  };
  expenses: ExpensesBreakdown & { total_kop: number };
  allocations: SaleDetailsAllocation[];
  totals: {
    revenue_kop: number;
    cost_kop: number;
    expenses_kop: number;
    profit_kop: number;
    margin_pct: number | null;
  };
  recalculated: boolean;
}

export interface ResetResponse {
  status: 'ok';
  seeded: SeedCounts;
  period: Period;
}

export interface SeedCounts {
  products: number;
  receipts: number;
  stock_lots: number;
  sales: number;
  sale_lines: number;
  expenses: number;
  fifo_allocations: number;
}

export interface InitialDashboardData {
  dashboard: DashboardResponse;
  products: ProductsResponse;
  marketplaces: MarketplacesResponse;
  receipts: ReceiptsResponse;
  sales: SalesResponse;
  stock: StockResponse;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
