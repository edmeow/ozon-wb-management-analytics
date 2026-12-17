import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import {
  afterEach,
  beforeAll,
  expect,
  vi,
} from 'vitest';
import { DashboardProvider } from '@/components/DashboardProvider';
import { MarketplacesPage } from '@/components/pages/MarketplacesPage';
import { OperationsPage } from '@/components/pages/OperationsPage';
import { OverviewPage } from '@/components/pages/OverviewPage';
import { ProductsPage } from '@/components/pages/ProductsPage';
import { StockPage } from '@/components/pages/StockPage';
import { ReceiptFormModal } from '@/components/ReceiptFormModal';
import { SaleFormModal } from '@/components/SaleFormModal';
import { AppShell } from '@/components/AppShell';
import type {
  DashboardResponse,
  InitialDashboardData,
  MarketplaceReportItem,
  ProductReportItem,
  SaleDetailsResponse,
  SaleItem,
  StockResponse,
} from '@/lib/types';

let mockPathname = '/';

export function getMockPathname(): string {
  return mockPathname;
}

export function setMockPathname(path: string): void {
  mockPathname = path;
}

export function setupDomEnvironment(): void {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });

    class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    (globalThis as unknown as { ResizeObserver: typeof MockResizeObserver }).ResizeObserver =
      MockResizeObserver;
    if (!window.ResizeObserver) {
      (window as unknown as { ResizeObserver: typeof MockResizeObserver }).ResizeObserver =
        MockResizeObserver;
    }

    // jsdom logs "Not implemented" when Ant Design measures scrollbars with a pseudo-element.
    const originalGetComputedStyle = window.getComputedStyle.bind(window);
    window.getComputedStyle = ((element: Element) =>
      originalGetComputedStyle(element)) as typeof window.getComputedStyle;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
}

export const dashboard: DashboardResponse = {
  period: { from: '2025-12-01', to: '2025-12-07' },
  revenue_kop: 690000,
  cost_kop: 400000,
  expenses_kop: 129000,
  expenses_breakdown: {
    commission_kop: 69000,
    logistics_kop: 27000,
    advertising_kop: 33000,
  },
  profit_kop: 161000,
  margin_pct: 23.33,
  stock: {
    as_of: '2025-12-07',
    quantity: 4,
    value_kop: 280000,
  },
};

export const products: ProductReportItem[] = [
  {
    product_id: 1,
    internal_sku: 'A',
    name: 'Товар А',
    quantity_sold: 3,
    revenue_kop: 450000,
    cost_kop: 280000,
    expenses_kop: 85000,
    profit_kop: 85000,
    margin_pct: 18.89,
    stock_quantity: 1,
    stock_value_kop: 100000,
  },
  {
    product_id: 2,
    internal_sku: 'B',
    name: 'Товар Б',
    quantity_sold: 2,
    revenue_kop: 240000,
    cost_kop: 120000,
    expenses_kop: 44000,
    profit_kop: 76000,
    margin_pct: 31.67,
    stock_quantity: 3,
    stock_value_kop: 180000,
  },
];

export const marketplaces: MarketplaceReportItem[] = [
  {
    marketplace: 'ozon',
    revenue_kop: 540000,
    cost_kop: 300000,
    expenses_kop: 99000,
    profit_kop: 141000,
    margin_pct: 26.11,
  },
  {
    marketplace: 'wb',
    revenue_kop: 150000,
    cost_kop: 100000,
    expenses_kop: 30000,
    profit_kop: 20000,
    margin_pct: 13.33,
  },
];

export const stockData: StockResponse = {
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
};

export const sales: SaleItem[] = [
  {
    id: 1,
    marketplace: 'ozon',
    sale_number: 'OZ-001',
    occurred_at: '2025-12-05',
    sale_line_id: 1,
    product_id: 1,
    product_name: 'Товар А',
    quantity: 2,
    unit_price_kop: 150000,
    revenue_kop: 300000,
    cost_kop: 180000,
    expenses_kop: 55000,
    profit_kop: 65000,
    margin_pct: 21.67,
  },
  {
    id: 3,
    marketplace: 'ozon',
    sale_number: 'OZ-002',
    occurred_at: '2025-12-07',
    sale_line_id: 3,
    product_id: 2,
    product_name: 'Товар Б',
    quantity: 2,
    unit_price_kop: 120000,
    revenue_kop: 240000,
    cost_kop: 120000,
    expenses_kop: 44000,
    profit_kop: 76000,
    margin_pct: 31.67,
  },
];

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const saleDetails = (
  lotId: number,
  lotDate: string,
  totalKop: number,
): SaleDetailsResponse => ({
  sale: { id: 1, marketplace: 'ozon', sale_number: 'OZ-001', occurred_at: '2025-12-05' },
  line: {
    id: 1,
    product_id: 1,
    product_name: 'Товар А',
    quantity: 2,
    unit_price_kop: 150000,
    revenue_kop: 300000,
  },
  allocations: [
    {
      id: 1,
      stock_lot_id: lotId,
      lot_date: lotDate,
      quantity: 2,
      unit_cost_kop: totalKop / 2,
      cost_kop: totalKop,
    },
  ],
  expenses: {
    commission_kop: totalKop,
    logistics_kop: 0,
    advertising_kop: 0,
    total_kop: totalKop,
  },
  totals: { cost_kop: totalKop, profit_kop: 65000, margin_pct: 21.67 },
});

export const initialData = {
  dashboard,
  products: { period: dashboard.period, items: products },
  marketplaces: { period: dashboard.period, items: marketplaces },
  receipts: { items: [] },
  sales: { items: sales },
  stock: stockData,
};

export const refreshedPeriod = { from: '2025-12-02', to: '2025-12-07' };

export function makeSnapshot(overrides: {
  dashboard?: DashboardResponse;
  products?: unknown;
  marketplaces?: unknown;
  receipts?: unknown;
  sales?: unknown;
  stock?: StockResponse;
} = {}) {
  const period = overrides.dashboard?.period ?? dashboard.period;
  return {
    dashboard: overrides.dashboard ?? dashboard,
    products: overrides.products ?? { period, items: products },
    marketplaces: overrides.marketplaces ?? { period, items: marketplaces },
    receipts: overrides.receipts ?? { items: [] },
    sales: overrides.sales ?? { items: sales },
    stock: overrides.stock ?? stockData,
  };
}

export function mockDashboardFetch(stockHandler: () => Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = String(input);
    if (url.startsWith('/api/stock')) return stockHandler();
    if (url.startsWith('/api/snapshot')) {
      return Promise.resolve(
        jsonResponse(
          makeSnapshot({
            dashboard: { ...dashboard, period: refreshedPeriod },
            stock: stockData,
          }),
        ),
      );
    }
    return Promise.resolve(
      jsonResponse({ error: { code: 'NOT_FOUND', message: 'Не найдено' } }, 404),
    );
  });
}

export function clickPickerDay(day: number) {
  const cells = Array.from(
    document.querySelectorAll('.ant-picker-panel')[0].querySelectorAll('.ant-picker-cell-in-view'),
  );
  const cell = cells.find((node) => node.textContent === String(day));
  expect(cell).toBeDefined();
  fireEvent.click(cell!);
}

export function changePeriod(fromDay: number, toDay: number) {
  const range = document.querySelector<HTMLElement>('.app-header .ant-picker-range')!;
  fireEvent.mouseDown(range);
  fireEvent.click(range);
  clickPickerDay(fromDay);
  clickPickerDay(toDay);
}

export function selectOption(
  label: string,
  optionText: string,
  root: Pick<typeof screen, 'getByLabelText'> = screen,
) {
  const combobox = root.getByLabelText(label);
  fireEvent.mouseDown(combobox);
  const option = screen.getByTitle(optionText);
  fireEvent.click(option);
}

export function renderInApp(ui: React.ReactElement) {
  return render(
    <ConfigProvider>
      <App>{ui}</App>
    </ConfigProvider>,
  );
}

export function renderPageForPath(path: string) {
  if (path === '/products') return <ProductsPage />;
  if (path === '/marketplaces') return <MarketplacesPage />;
  if (path === '/operations') return <OperationsPage />;
  if (path === '/stock') return <StockPage />;
  return <OverviewPage />;
}

export function renderDashboard(initialData: InitialDashboardData, initialPath = '/') {
  setMockPathname(initialPath);
  const tree = (path: string) => (
    <ConfigProvider>
      <App>
        <DashboardProvider initialData={initialData}>
          <AppShell>{renderPageForPath(path)}</AppShell>
        </DashboardProvider>
      </App>
    </ConfigProvider>
  );
  const result = render(tree(initialPath));
  return {
    ...result,
    navigate: (path: string) => {
      setMockPathname(path);
      result.rerender(tree(path));
    },
  };
}

export function renderSaleModal(
  props: Partial<React.ComponentProps<typeof SaleFormModal>> = {},
) {
  const onCancel = props.onCancel ?? vi.fn();
  const onSuccess = props.onSuccess ?? vi.fn();
  return renderInApp(
    <SaleFormModal
      open
      products={[products[1]]}
      defaultDate="2025-12-08"
      onCancel={onCancel}
      onSuccess={onSuccess}
      {...props}
    />,
  );
}

export function renderReceiptModal(
  props: Partial<React.ComponentProps<typeof ReceiptFormModal>> = {},
) {
  const onCancel = props.onCancel ?? vi.fn();
  const onSuccess = props.onSuccess ?? vi.fn();
  return renderInApp(
    <ReceiptFormModal
      open
      products={[products[1]]}
      defaultDate="2025-12-08"
      onCancel={onCancel}
      onSuccess={onSuccess}
      {...props}
    />,
  );
}

export function mockReadableDashboard(
  overrides: {
    dashboard?: DashboardResponse;
    stockHandler?: (url: string) => Promise<Response>;
  } = {},
) {
  const period = overrides.dashboard?.period ?? dashboard.period;
  return (input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url === '/api/reset') {
      return Promise.resolve(
        jsonResponse({
          status: 'ok',
          seeded: { products: 2 },
          period: { from: '2025-12-01', to: '2025-12-07' },
        }),
      );
    }
    if (url.startsWith('/api/stock')) {
      if (overrides.stockHandler) return overrides.stockHandler(url);
      return Promise.resolve(jsonResponse(stockData));
    }
    if (url.startsWith('/api/snapshot')) {
      return Promise.resolve(
        jsonResponse(
          makeSnapshot({
            dashboard: overrides.dashboard ?? dashboard,
            products: { period, items: products },
            marketplaces: { period, items: marketplaces },
          }),
        ),
      );
    }
    return Promise.resolve(
      jsonResponse({ error: { code: 'NOT_FOUND', message: 'Не найдено' } }, 404),
    );
  };
}

export const QUANTITY_ERROR = 'Количество должно быть целым числом от 1 до 1 000 000';

export function fieldItem(label: string): HTMLElement {
  return screen.getByLabelText(label).closest('.ant-form-item') as HTMLElement;
}

export function visibleSpinCount(): number {
  return Array.from(document.querySelectorAll('.ant-spin-spinning')).filter(
    (element) => !element.closest('.ant-tabs-content-hidden, .ant-tabs-tabpane-hidden'),
  ).length;
}

export async function expectFieldError(label: string, message: string): Promise<void> {
  const item = fieldItem(label);
  expect(await within(item).findByText(message)).toBeInTheDocument();
  expect(item).toHaveClass('ant-form-item-has-error');
}
