// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  render,
  screen,
  within,
} from '@testing-library/react';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setupDomEnvironment } from './test-utils';
import { KpiCards } from '@/components/KpiCards';
import { OverviewTab } from '@/components/OverviewTab';
import {
  formatDate,
  formatPercent,
  formatRub,
} from '@/lib/format';
import {
  dashboard,
  initialData,
  marketplaces,
  products,
  renderDashboard,
} from './test-utils';
import type {
  InitialDashboardData,
  MarketplaceReportItem,
  ProductReportItem,
} from '@/lib/types';

vi.mock('next/navigation', async () => {
  const utils = await import('./test-utils');
  return { usePathname: () => utils.getMockPathname() };
});

setupDomEnvironment();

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
    expect(formatDate('0099-12-05')).toBe('05.12.0099');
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

describe('OverviewPage index', () => {
  it('renders quick links, KPI cards and charts without the hero banner', () => {
    renderDashboard(initialData, '/');

    expect(document.querySelector('.overview-hero')).toBeNull();
    expect(screen.queryByText('Центр управления продажами')).not.toBeInTheDocument();

    const quickLinks = document.querySelector('.overview-quick-links') as HTMLElement;
    expect(quickLinks).not.toBeNull();
    const hrefs = within(quickLinks)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/products', '/marketplaces', '/operations', '/stock']);

    expect(document.querySelectorAll('.expim-kpi-card')).toHaveLength(6);
    expect(screen.getAllByText('Выручка').length).toBeGreaterThan(0);
    expect(screen.getAllByText('6 900,00 ₽').length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: 'Выручка и прибыль по товарам' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Доля выручки по маркетплейсам' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Прибыль по маркетплейсам' })).toBeInTheDocument();
  });

  it('keeps the zero-revenue loss state on the overview page', () => {
    const zeroProduct: ProductReportItem = {
      ...products[0],
      quantity_sold: 1,
      revenue_kop: 0,
      cost_kop: 60000,
      expenses_kop: 0,
      profit_kop: -60000,
      margin_pct: null,
    };
    const zeroMarketplace: MarketplaceReportItem = {
      marketplace: 'ozon',
      revenue_kop: 0,
      cost_kop: 60000,
      expenses_kop: 0,
      profit_kop: -60000,
      margin_pct: null,
    };
    const zeroInitial: InitialDashboardData = {
      ...initialData,
      dashboard: {
        ...dashboard,
        revenue_kop: 0,
        cost_kop: 60000,
        expenses_kop: 0,
        profit_kop: -60000,
        margin_pct: null,
      },
      products: { period: dashboard.period, items: [zeroProduct] },
      marketplaces: { period: dashboard.period, items: [zeroMarketplace] },
    };

    renderDashboard(zeroInitial, '/');

    expect(
      screen.getByText('Доля выручки недоступна: выручка за период равна 0'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('-600,00 ₽').length).toBeGreaterThan(0);
    expect(
      Array.from(document.querySelectorAll('.expim-kpi-card__value')).some(
        (element) => element.textContent === '—',
      ),
    ).toBe(true);
    expect(document.querySelectorAll('.expim-kpi-card')).toHaveLength(6);
  });
});

describe('OverviewTab', () => {
  it('plots signed profit bars alongside the marketplace revenue donut', () => {
    render(<OverviewTab products={products} marketplaces={marketplaces} />);

    const donut = screen.getByRole('img', { name: 'Доля выручки по маркетплейсам' });
    expect(donut).toBeInTheDocument();
    const donutColors = Array.from(donut.querySelectorAll('circle'))
      .map((circle) => circle.getAttribute('stroke'))
      .filter((stroke) => stroke && stroke !== '#F0ECE6');
    expect(donutColors).toEqual(['#005BFF', '#FA47D8']);
    const swatches = Array.from(
      document.querySelectorAll<HTMLElement>('.expim-marketplaces-legend__swatch'),
    );
    expect(swatches).toHaveLength(2);
    expect(swatches[0].style.background).toBe('rgb(0, 91, 255)');
    expect(swatches[1].style.background).toBe('rgb(250, 71, 216)');

    const chart = screen.getByTestId('marketplace-profit-chart');
    const bars = within(chart).getAllByTestId('marketplace-profit-bar');
    expect(bars).toHaveLength(2);
    expect(bars.every((bar) => bar.getAttribute('fill') === '#1E9E62')).toBe(true);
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
    expect(bars[0]).toHaveAttribute('fill', '#D14343');
    expect(bars[1]).toHaveAttribute('fill', '#1E9E62');
    expect(within(chart).getByText('-200,00 ₽')).toBeInTheDocument();
  });

  it('shows an empty state when there are no sales', () => {
    render(
      <OverviewTab
        products={products.map((item) => ({
          ...item,
          quantity_sold: 0,
          revenue_kop: 0,
          profit_kop: 0,
        }))}
        marketplaces={[]}
      />,
    );

    expect(screen.getByText('Нет данных за выбранный период')).toBeInTheDocument();
    expect(screen.queryByTestId('marketplace-profit-chart')).not.toBeInTheDocument();
  });

  it('keeps losses and profit bars visible for zero-revenue sales', () => {
    const zeroRevenueProduct: ProductReportItem = {
      ...products[0],
      quantity_sold: 1,
      revenue_kop: 0,
      cost_kop: 60000,
      expenses_kop: 0,
      profit_kop: -60000,
      margin_pct: null,
    };
    const zeroRevenueMarketplace: MarketplaceReportItem = {
      marketplace: 'ozon',
      revenue_kop: 0,
      cost_kop: 60000,
      expenses_kop: 0,
      profit_kop: -60000,
      margin_pct: null,
    };

    render(
      <OverviewTab
        products={[zeroRevenueProduct]}
        marketplaces={[zeroRevenueMarketplace]}
      />,
    );

    expect(screen.queryByText('Нет данных за выбранный период')).not.toBeInTheDocument();
    expect(screen.getAllByText('-600,00 ₽').length).toBeGreaterThan(0);
    expect(
      screen.getByText('Доля выручки недоступна: выручка за период равна 0'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('img', { name: 'Доля выручки по маркетплейсам' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/0,0%/)).not.toBeInTheDocument();

    const chart = screen.getByTestId('marketplace-profit-chart');
    const bars = within(chart).getAllByTestId('marketplace-profit-bar');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAttribute('fill', '#D14343');
    expect(Number(bars[0].getAttribute('width'))).toBeGreaterThan(0);
    expect(bars[0].getAttribute('x')).not.toBe('NaN');
    expect(within(chart).getByText('-600,00 ₽')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Выручка и прибыль по товарам' })).toBeInTheDocument();
  });
});
