// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import dayjs from 'dayjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppHeader } from '@/components/AppHeader';
import { KpiCards } from '@/components/KpiCards';
import { OverviewTab } from '@/components/OverviewTab';
import { ProductsTable } from '@/components/ProductsTable';
import { SaleDetailsDrawer } from '@/components/SaleDetailsDrawer';
import { SalesTable } from '@/components/SalesTable';
import { StockTable } from '@/components/StockTable';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type {
  DashboardResponse,
  MarketplaceReportItem,
  ProductReportItem,
  SaleDetailsResponse,
  SaleItem,
  StockResponse,
} from '@/lib/types';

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

const dashboard: DashboardResponse = {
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

describe('format helpers', () => {
  it('formats rubles with two decimals and space separators', () => {
    expect(formatRub(690000)).toBe('6 900,00 ₽');
    expect(formatRub(280000)).toBe('2 800,00 ₽');
    expect(formatRub(0)).toBe('0,00 ₽');
  });

  it('formats percents and null', () => {
    expect(formatPercent(23.33)).toBe('23,33%');
    expect(formatPercent(null)).toBe('—');
  });

  it('formats ISO dates and null', () => {
    expect(formatDate('2025-12-01')).toBe('01.12.2025');
    expect(formatDate(null)).toBe('—');
  });
});

describe('KpiCards', () => {
  it('renders the six reference KPI values', () => {
    render(<KpiCards dashboard={dashboard} />);

    expect(screen.getByText('Выручка')).toBeInTheDocument();
    expect(screen.getByText('Расходы')).toBeInTheDocument();
    expect(screen.getByText('Себестоимость')).toBeInTheDocument();
    expect(screen.getByText('Прибыль')).toBeInTheDocument();
    expect(screen.getByText('Маржинальность')).toBeInTheDocument();
    expect(screen.getByText('Стоимость остатков')).toBeInTheDocument();

    expect(screen.getByText('23,33%')).toBeInTheDocument();
    expect(screen.getByText('6 900,00 ₽')).toBeInTheDocument();
    expect(screen.getByText('2 800,00 ₽')).toBeInTheDocument();
    expect(screen.getByText('1 610,00 ₽')).toBeInTheDocument();
    expect(screen.getByText('4 000,00 ₽')).toBeInTheDocument();
    expect(screen.getByText('1 290,00 ₽')).toBeInTheDocument();
    expect(screen.getByText('на 07.12.2025')).toBeInTheDocument();
  });

  it('shows a dash for null margin', () => {
    render(<KpiCards dashboard={{ ...dashboard, margin_pct: null }} />);

    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('23,33%')).not.toBeInTheDocument();
  });

  it('shows a standalone dash for a missing stock date', () => {
    render(
      <KpiCards
        dashboard={{
          ...dashboard,
          stock: { as_of: null, quantity: 0, value_kop: 0 },
        }}
      />,
    );

    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('на —')).not.toBeInTheDocument();
  });
});

const products: ProductReportItem[] = [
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

const marketplaces: MarketplaceReportItem[] = [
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

describe('AppHeader locale', () => {
  it('initializes the Day.js Russian locale in the client module', () => {
    render(
      <AppHeader
        period={{ from: '2025-12-01', to: '2025-12-07' }}
        loading={false}
        onPeriodChange={() => {}}
      />,
    );

    expect(dayjs.locale()).toBe('ru');
    expect(dayjs('2025-12-01').format('MMMM')).toBe('декабрь');
  });
});

describe('OverviewTab', () => {
  it('plots signed profit bars alongside the marketplace revenue donut', () => {
    render(<OverviewTab products={products} marketplaces={marketplaces} />);

    expect(
      screen.getByRole('img', { name: 'Доля выручки по маркетплейсам' }),
    ).toBeInTheDocument();
    const chart = screen.getByTestId('marketplace-profit-chart');
    const bars = within(chart).getAllByTestId('marketplace-profit-bar');
    expect(bars).toHaveLength(2);
    expect(bars.every((bar) => bar.getAttribute('fill') === '#52c41a')).toBe(true);
    expect(within(chart).getByText('1 410,00 ₽')).toBeInTheDocument();
    expect(within(chart).getByText('200,00 ₽')).toBeInTheDocument();
  });

  it('keeps seed profit bars within the bar area and value labels clear of them', () => {
    render(<OverviewTab products={products} marketplaces={marketplaces} />);

    const chart = screen.getByTestId('marketplace-profit-chart');
    const bars = within(chart).getAllByTestId('marketplace-profit-bar');
    expect(bars).toHaveLength(2);

    for (const bar of bars) {
      const x = Number(bar.getAttribute('x'));
      const width = Number(bar.getAttribute('width'));
      expect(x).toBeGreaterThanOrEqual(92);
      expect(x + width).toBeLessThanOrEqual(328);
      expect(width).toBeGreaterThan(0);
    }

    const ozonBar = chart.querySelector('[data-marketplace="ozon"]')!;
    const wbBar = chart.querySelector('[data-marketplace="wb"]')!;
    expect(Number(ozonBar.getAttribute('width'))).toBeGreaterThan(
      Number(wbBar.getAttribute('width')),
    );

    const valueLabels = Array.from(chart.querySelectorAll('text')).filter((node) =>
      (node.textContent ?? '').includes('₽'),
    );
    expect(valueLabels).toHaveLength(2);
    for (const label of valueLabels) {
      expect(Number(label.getAttribute('x'))).toBeGreaterThanOrEqual(328);
      expect(Number(label.getAttribute('x'))).toBeLessThan(440);
    }
  });

  it('places negative bars left of the baseline and stays inside the viewBox', () => {
    render(
      <OverviewTab
        products={products}
        marketplaces={[
          marketplaces[0],
          { ...marketplaces[1], profit_kop: -20000 },
        ]}
      />,
    );

    const chart = screen.getByTestId('marketplace-profit-chart');
    const baseline = chart.querySelector('line')!;
    const zeroX = Number(baseline.getAttribute('x1'));
    const ozonBar = chart.querySelector('[data-marketplace="ozon"]')!;
    const wbBar = chart.querySelector('[data-marketplace="wb"]')!;
    const ozonX = Number(ozonBar.getAttribute('x'));
    const ozonWidth = Number(ozonBar.getAttribute('width'));
    const wbX = Number(wbBar.getAttribute('x'));
    const wbWidth = Number(wbBar.getAttribute('width'));

    expect(wbX).toBeGreaterThanOrEqual(92);
    expect(wbX + wbWidth).toBeLessThanOrEqual(328);
    expect(ozonX).toBeGreaterThanOrEqual(92);
    expect(ozonX + ozonWidth).toBeLessThanOrEqual(328);
    expect(ozonX).toBeCloseTo(zeroX, 5);
    expect(wbX + wbWidth).toBeCloseTo(zeroX, 5);
    expect(wbX).toBeLessThan(zeroX);
    expect(ozonX).toBeGreaterThanOrEqual(zeroX);
  });

  it('keeps all-negative bars inside the viewBox', () => {
    render(
      <OverviewTab
        products={products}
        marketplaces={[
          { ...marketplaces[0], profit_kop: -141000 },
          { ...marketplaces[1], profit_kop: -20000 },
        ]}
      />,
    );

    const chart = screen.getByTestId('marketplace-profit-chart');
    const bars = within(chart).getAllByTestId('marketplace-profit-bar');
    expect(bars).toHaveLength(2);

    for (const bar of bars) {
      const x = Number(bar.getAttribute('x'));
      const width = Number(bar.getAttribute('width'));
      expect(x).toBeGreaterThanOrEqual(92);
      expect(x + width).toBeLessThanOrEqual(328);
      expect(width).toBeGreaterThan(0);
    }
  });

  it('renders a negative profit bar in red with its signed value', () => {
    render(
      <OverviewTab
        products={products}
        marketplaces={[
          { ...marketplaces[0], profit_kop: -20000 },
          marketplaces[1],
        ]}
      />,
    );

    const chart = screen.getByTestId('marketplace-profit-chart');
    const bars = within(chart).getAllByTestId('marketplace-profit-bar');
    expect(bars[0]).toHaveAttribute('fill', '#cf1322');
    expect(bars[1]).toHaveAttribute('fill', '#52c41a');
    expect(within(chart).getByText('-200,00 ₽')).toBeInTheDocument();
  });

  it('shows an empty state when there is no revenue', () => {
    render(
      <OverviewTab
        products={[]}
        marketplaces={[
          {
            marketplace: 'ozon',
            revenue_kop: 0,
            cost_kop: 0,
            expenses_kop: 0,
            profit_kop: 0,
            margin_pct: null,
          },
        ]}
      />,
    );

    expect(screen.getByText('Нет данных за выбранный период')).toBeInTheDocument();
    expect(screen.queryByTestId('marketplace-profit-chart')).not.toBeInTheDocument();
  });
});

const stockData: StockResponse = {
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

describe('StockTable', () => {
  it('marks consumed lots and shows the stock totals', () => {
    render(<StockTable data={stockData} />);

    const rows = screen.getAllByRole('row');
    const firstLotRow = rows.find((row) => within(row).queryByText('01.12.2025'));
    expect(firstLotRow).toBeDefined();
    expect(within(firstLotRow!).getByText('израсходована')).toBeInTheDocument();

    expect(screen.getAllByText('2 800,00 ₽').length).toBeGreaterThan(0);
  });
});

describe('SaleDetailsDrawer', () => {
  it('shows «Продажа не найдена» when the sale is missing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Продажа не найдена' } }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<SaleDetailsDrawer saleId={1} onClose={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('Продажа не найдена')).toBeInTheDocument();
    });
  });

  it('renders sale details, FIFO allocations and totals', async () => {
    const details: SaleDetailsResponse = {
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
          stock_lot_id: 1,
          lot_date: '2025-12-01',
          quantity: 1,
          unit_cost_kop: 80000,
          cost_kop: 80000,
        },
        {
          id: 2,
          stock_lot_id: 2,
          lot_date: '2025-12-03',
          quantity: 1,
          unit_cost_kop: 100000,
          cost_kop: 100000,
        },
      ],
      expenses: {
        commission_kop: 30000,
        logistics_kop: 10000,
        advertising_kop: 15000,
        total_kop: 55000,
      },
      totals: { cost_kop: 180000, profit_kop: 65000, margin_pct: 21.67 },
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(details), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<SaleDetailsDrawer saleId={1} onClose={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('21,67%')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith('/api/sales/1/details', expect.anything());
    expect(screen.getAllByText('01.12.2025').length).toBeGreaterThan(0);
    expect(screen.getAllByText('550,00 ₽').length).toBeGreaterThan(0);
    expect(screen.getAllByText('650,00 ₽').length).toBeGreaterThan(0);
  });
});

const sales: SaleItem[] = [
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

describe('SalesTable', () => {
  it('lazy-loads FIFO allocations and expenses on expand and opens details', async () => {
    const onOpenDetails = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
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
              stock_lot_id: 1,
              lot_date: '2025-12-01',
              quantity: 1,
              unit_cost_kop: 80000,
              cost_kop: 80000,
            },
            {
              id: 2,
              stock_lot_id: 2,
              lot_date: '2025-12-03',
              quantity: 1,
              unit_cost_kop: 100000,
              cost_kop: 100000,
            },
          ],
          expenses: {
            commission_kop: 30000,
            logistics_kop: 10000,
            advertising_kop: 15000,
            total_kop: 55000,
          },
          totals: { cost_kop: 180000, profit_kop: 65000, margin_pct: 21.67 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { container } = render(
      <SalesTable items={sales} onOpenDetails={onOpenDetails} />,
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    const expandButton = container.querySelector('.ant-table-row-expand-icon');
    expect(expandButton).not.toBeNull();
    fireEvent.click(expandButton!);

    await waitFor(() => {
      expect(screen.getByText('Комиссия')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith('/api/sales/1/details', expect.anything());
    expect(screen.getByText('1 800,00 ₽')).toBeInTheDocument();
    expect(screen.getAllByText('550,00 ₽').length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Детали' })[0]);
    expect(onOpenDetails).toHaveBeenCalledWith(1);
  });
});

describe('ProductsTable', () => {
  it('opens a drawer with the product sales and forwards «Детали»', () => {
    const onOpenSale = vi.fn();
    render(
      <ProductsTable items={products} sales={sales} onOpenSale={onOpenSale} />,
    );

    fireEvent.click(screen.getByText('Товар А'));

    const drawerTitle = screen.getByText('Продажи товара «Товар А»');
    expect(drawerTitle).toBeInTheDocument();
    const drawer = drawerTitle.closest('.ant-drawer') as HTMLElement;
    expect(within(drawer).getByText('3 000,00 ₽')).toBeInTheDocument();
    expect(within(drawer).queryByText('2 400,00 ₽')).not.toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Детали' }));
    expect(onOpenSale).toHaveBeenCalledWith(1);
  });
});
