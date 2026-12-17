// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppFooter } from '@/components/AppFooter';
import { AppHeader } from '@/components/AppHeader';
import { AppShell } from '@/components/AppShell';
import { ExpimLogo } from '@/components/brand/ExpimLogo';
import { DashboardProvider } from '@/components/DashboardProvider';
import { KpiCards } from '@/components/KpiCards';
import { OverviewTab } from '@/components/OverviewTab';
import { MarketplacesPage } from '@/components/pages/MarketplacesPage';
import { OperationsPage } from '@/components/pages/OperationsPage';
import { OverviewPage } from '@/components/pages/OverviewPage';
import { ProductsPage } from '@/components/pages/ProductsPage';
import { StockPage } from '@/components/pages/StockPage';
import { ProductsTable } from '@/components/ProductsTable';
import { ReceiptFormModal } from '@/components/ReceiptFormModal';
import { SaleDetailsDrawer } from '@/components/SaleDetailsDrawer';
import { SaleFormModal } from '@/components/SaleFormModal';
import { SalesTable } from '@/components/SalesTable';
import { Sidebar } from '@/components/Sidebar';
import { StockTable } from '@/components/StockTable';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import { EXPIM_COLORS, EXPIM_THEME } from '@/lib/theme';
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

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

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
        resetting={false}
        onPeriodChange={() => {}}
        onAddReceipt={() => {}}
        onAddSale={() => {}}
        onReset={() => {}}
      />,
    );

    expect(dayjs.locale()).toBe('ru');
    expect(dayjs('2025-12-01').format('MMMM')).toBe('декабрь');
  });

  it('uses branded header actions and compact period picker', () => {
    render(
      <AppHeader
        period={{ from: '2025-12-01', to: '2025-12-07' }}
        loading={false}
        resetting={false}
        onPeriodChange={() => {}}
        onAddReceipt={() => {}}
        onAddSale={() => {}}
        onReset={() => {}}
      />,
    );

    expect(document.querySelector('.app-header__actions')).not.toBeNull();
    expect(document.querySelector('.app-header__range-picker')).not.toBeNull();
    expect(document.querySelector('.app-header__range-separator')).toHaveTextContent('—');
    expect(document.querySelector('.ant-picker-range .anticon-swap-right')).toBeNull();
    const saleButton = screen.getByRole('button', { name: 'Добавить продажу' });
    expect(saleButton).toHaveClass('ant-btn-primary');
    expect(saleButton.querySelector('svg')).not.toBeNull();
    const receiptButton = screen.getByRole('button', { name: 'Добавить поступление' });
    expect(receiptButton).toHaveClass('ant-btn-primary');
    expect(receiptButton.querySelector('svg')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Сбросить данные' }).querySelector('svg'),
    ).not.toBeNull();
  });
});

describe('EXPIM brand foundation', () => {
  it('renders the logo image with alt/title and wordmark', () => {
    render(<ExpimLogo variant="light" size={36} />);

    const image = screen.getByRole('img', { name: 'EXPIM' });
    expect(image).toHaveAttribute('src', '/expim-logo.jpg');
    expect(image).toHaveAttribute('title', 'EXPIM');
    expect(screen.getByText('EXPIM')).toHaveClass('expim-logo__wordmark');
    expect(image.closest('.expim-logo')).toHaveClass('expim-logo--light');
  });

  it('can hide the wordmark', () => {
    render(<ExpimLogo variant="dark" showWordmark={false} />);

    expect(screen.queryByText('EXPIM')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'EXPIM' }).closest('.expim-logo')).toHaveClass(
      'expim-logo--dark',
    );
  });

  it('renders sidebar links, active state and navigation callback without channel links', () => {
    const onNavigate = vi.fn();
    render(<Sidebar activePath="/products" onNavigate={onNavigate} />);

    const rows: Array<[string, string]> = [
      ['Обзор', '/'],
      ['Товары', '/products'],
      ['Маркетплейсы', '/marketplaces'],
      ['Операции', '/operations'],
      ['Остатки', '/stock'],
    ];
    for (const [label, href] of rows) {
      const link = screen.getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', href);
    }

    const active = screen.getByRole('link', { name: 'Товары' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(active).toHaveClass('app-sidebar__link--active');
    expect(screen.getByRole('link', { name: 'Обзор' })).not.toHaveAttribute('aria-current');

    expect(document.querySelector('a[href*="t.me"]')).toBeNull();
    expect(screen.queryByText(/Telegram/i)).not.toBeInTheDocument();

    const operationsLink = screen.getByRole('link', { name: 'Операции' });
    const preventNavigation = (event: MouseEvent) => event.preventDefault();
    document.addEventListener('click', preventNavigation);
    try {
      for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey'] as const) {
        fireEvent.click(operationsLink, { [modifier]: true });
      }
      fireEvent.click(operationsLink, { button: 1 });
      expect(onNavigate).not.toHaveBeenCalled();

      const preventedLink = screen.getByRole('link', { name: 'Товары' });
      preventedLink.addEventListener('click', (event) => event.preventDefault(), {
        once: true,
      });
      fireEvent.click(preventedLink);
      expect(onNavigate).not.toHaveBeenCalled();

      fireEvent.click(operationsLink);
      expect(onNavigate).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('click', preventNavigation);
    }
  });

  it('renders footer brand and demo note without channel links', () => {
    render(<AppFooter />);

    expect(screen.getByText('© 2026 EXPIM')).toBeInTheDocument();
    expect(screen.getByText('Управленческая аналитика')).toBeInTheDocument();
    expect(screen.getByText(/Демо-прототип/)).toBeInTheDocument();
    expect(document.querySelector('a[href*="t.me"]')).toBeNull();
    expect(screen.queryByText(/Telegram/i)).not.toBeInTheDocument();
  });

  it('maps brand palette tokens in the Antd theme', () => {
    expect(EXPIM_THEME.token?.colorPrimary).toBe('#F15A24');
    expect(EXPIM_THEME.token?.colorBgLayout).toBe('#F4F2EE');
    expect(EXPIM_THEME.token?.borderRadius).toBe(12);
  });

  it('keeps brand control text contrast at or above 4.5:1', () => {
    const relativeLuminance = (hex: string) => {
      const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
      const [r, g, b] = channels.map((value) =>
        value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrastRatio = (foreground: string, background: string) => {
      const first = relativeLuminance(foreground);
      const second = relativeLuminance(background);
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    };

    expect(contrastRatio(EXPIM_COLORS.onPrimary, EXPIM_COLORS.primary)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(
      contrastRatio(EXPIM_COLORS.onPrimary, EXPIM_COLORS.primaryControlHover),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(EXPIM_COLORS.onPrimary, EXPIM_COLORS.primaryControlActive),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(EXPIM_COLORS.primaryText, EXPIM_COLORS.canvas),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(EXPIM_COLORS.primaryText, EXPIM_COLORS.surface),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(EXPIM_COLORS.primaryTextHover, EXPIM_COLORS.canvas),
    ).toBeGreaterThanOrEqual(4.5);

    const buttonText = String(EXPIM_THEME.components?.Button?.primaryColor);
    expect(contrastRatio(buttonText, String(EXPIM_THEME.token?.colorPrimary))).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(
      contrastRatio(buttonText, String(EXPIM_THEME.token?.colorPrimaryHover)),
    ).toBeGreaterThanOrEqual(4.5);
    for (const tabStyle of [
      EXPIM_THEME.components?.Tabs?.itemColor,
      EXPIM_THEME.components?.Tabs?.itemSelectedColor,
      EXPIM_THEME.components?.Tabs?.itemHoverColor,
      EXPIM_THEME.components?.Tabs?.itemActiveColor,
    ]) {
      expect(contrastRatio(String(tabStyle), EXPIM_COLORS.canvas)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(String(tabStyle), EXPIM_COLORS.surface)).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      contrastRatio(String(EXPIM_THEME.token?.colorLink), EXPIM_COLORS.canvas),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

describe('AppShell routes and persistence', () => {
  it('changes active nav, title and page content without remounting shell or resetting provider state', async () => {
    mockDashboardFetch(() => Promise.resolve(jsonResponse(stockData)));
    const view = renderDashboard(initialData, '/');
    const header = document.querySelector('.app-header') as HTMLElement;
    const sidebar = document.querySelector('.app-sidebar');
    const footer = document.querySelector('.app-footer');

    expect(within(header).getByText('Обзор')).toBeInTheDocument();
    expect(
      within(header).getByText('Сводка по бизнесу за выбранный период'),
    ).toBeInTheDocument();
    expect(document.querySelector('.app-sidebar__link--active')).toHaveTextContent('Обзор');
    expect(document.querySelectorAll('.expim-kpi-card').length).toBeGreaterThan(0);
    expect(screen.getByText('© 2026 EXPIM')).toBeInTheDocument();

    changePeriod(2, 7);
    const rangeInputs = () =>
      Array.from(
        document.querySelectorAll<HTMLInputElement>('.app-header .ant-picker-range input'),
      );
    await waitFor(() => {
      expect(rangeInputs()[0].value).toBe('02.12.2025');
    });

    view.navigate('/products');
    expect(document.querySelector('.app-sidebar')).toBe(sidebar);
    expect(document.querySelector('.app-footer')).toBe(footer);
    expect(document.querySelector('.app-sidebar__link--active')).toHaveTextContent('Товары');
    expect(within(header).getByText('Товары')).toBeInTheDocument();
    expect(
      within(header).queryByText('Сводка по бизнесу за выбранный период'),
    ).not.toBeInTheDocument();
    expect(document.querySelectorAll('.expim-kpi-card')).toHaveLength(0);
    expect(screen.getByText('Товар А')).toBeInTheDocument();
    expect(rangeInputs()[0].value).toBe('02.12.2025');
    expect(rangeInputs()[1].value).toBe('07.12.2025');

    view.navigate('/operations');
    expect(within(header).getByText('Операции')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Продажи' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Поступления' })).toBeInTheDocument();
    expect(screen.getByText('OZ-001')).toBeInTheDocument();

    view.navigate('/stock');
    expect(within(header).getByText('Остатки')).toBeInTheDocument();
    expect(screen.getByLabelText('Дата остатков')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'На дату' })).toBeInTheDocument();

    view.navigate('/marketplaces');
    expect(within(header).getByText('Маркетплейсы')).toBeInTheDocument();
    expect(screen.getByText('Ozon')).toBeInTheDocument();

    view.navigate('/unknown');
    expect(within(header).getByText('Управленческая аналитика')).toBeInTheDocument();
    expect(document.querySelector('.app-sidebar__link--active')).toBeNull();
  });

  it('opens an accessible navigation drawer and closes it by link, Escape and mask', async () => {
    renderDashboard(initialData, '/');
    const drawerRoot = () =>
      document.querySelector('.app-shell__drawer')?.closest('.ant-drawer') ??
      document.querySelector('.ant-drawer');
    const openDrawer = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Открыть меню навигации' }));
      await waitFor(() => {
        expect(drawerRoot()).toHaveClass('ant-drawer-open');
      });
      return screen.getByRole('dialog', { name: 'Навигация EXPIM' });
    };
    const expectClosed = async () => {
      await waitFor(() => {
        expect(drawerRoot()).not.toHaveClass('ant-drawer-open');
      });
    };

    const dialog = await openDrawer();
    expect(within(dialog).getByRole('link', { name: 'Операции' })).toHaveAttribute(
      'href',
      '/operations',
    );
    const preventNavigation = (event: MouseEvent) => event.preventDefault();
    document.addEventListener('click', preventNavigation);
    fireEvent.click(within(dialog).getByRole('link', { name: 'Операции' }));
    document.removeEventListener('click', preventNavigation);
    await expectClosed();

    await openDrawer();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
    });
    await expectClosed();

    await openDrawer();
    const mask = document.querySelector('.ant-drawer-mask') as HTMLElement;
    expect(mask).not.toBeNull();
    fireEvent.click(mask);
    await expectClosed();
  });

  it('defines sticky header and desktop-hidden mobile menu button styles', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    expect(css).toMatch(/\.app-header\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/s);
    expect(css).toMatch(
      /\.app-header\.ant-layout-header\s*\{[^}]*background(?:-color)?:\s*(?:#FFFFFF|var\(--expim-surface)/s,
    );
    expect(css).toMatch(
      /\.app-header \.app-header__menu-button\.ant-btn\s*\{[^}]*display:\s*none;/s,
    );
    expect(css).toMatch(
      /@media \(max-width: 1023px\)[\s\S]*\.app-header \.app-header__menu-button\.ant-btn\s*\{[^}]*display:\s*inline-flex;/s,
    );
  });

  it('closes the mobile drawer when the viewport switches to desktop', async () => {
    let changeListener: ((event: MediaQueryListEvent) => void) | null = null;
    const originalMatchMedia = window.matchMedia;
    const matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (type: string, listener: (event: MediaQueryListEvent) => void) => {
        if (query === '(min-width: 1024px)' && type === 'change') {
          changeListener = listener;
        }
      },
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: matchMediaMock,
    });
    try {
      renderDashboard(initialData, '/');
      fireEvent.click(screen.getByRole('button', { name: 'Открыть меню навигации' }));
      await waitFor(() => {
        expect(
          document.querySelector('.app-shell__drawer')?.closest('.ant-drawer'),
        ).toHaveClass('ant-drawer-open');
      });
      expect(changeListener).not.toBeNull();
      act(() => {
        changeListener?.({ matches: true } as MediaQueryListEvent);
      });
      await waitFor(() => {
        expect(
          document.querySelector('.app-shell__drawer')?.closest('.ant-drawer'),
        ).not.toHaveClass('ant-drawer-open');
      });
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: originalMatchMedia,
      });
    }
  });

  it('keeps an in-flight sale details request across route navigation without refetching', async () => {
    const detailsRequest = deferred<Response>();
    let detailsCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') {
        detailsCalls += 1;
        return detailsRequest.promise;
      }
      return mockReadableDashboard()(input, init);
    });

    const view = renderDashboard(initialData, '/operations');
    fireEvent.click(document.querySelector('.ant-table-row-expand-icon')!);
    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    expect(detailsCalls).toBe(1);

    view.navigate('/stock');
    await act(async () => {
      detailsRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await detailsRequest.promise;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    view.navigate('/operations');
    await waitFor(() => {
      const expandedRow = document.querySelector('.ant-table-expanded-row') as HTMLElement | null;
      expect(expandedRow).not.toBeNull();
      expect(within(expandedRow!).getByText('Расходы')).toBeInTheDocument();
    });
    expect(detailsCalls).toBe(1);
  });

  it('does not fetch sale details when remounting during a pending reset', async () => {
    const detailsRequest = deferred<Response>();
    const resetRequest = deferred<Response>();
    let detailsCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') {
        detailsCalls += 1;
        return detailsRequest.promise;
      }
      if (url === '/api/reset' && init?.method === 'POST') return resetRequest.promise;
      return mockReadableDashboard()(input, init);
    });

    const view = renderDashboard(initialData, '/operations');
    fireEvent.click(document.querySelector('.ant-table-row-expand-icon')!);
    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    expect(detailsCalls).toBe(1);

    view.navigate('/stock');
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Дата остатков')).toBeDisabled();
    });

    view.navigate('/operations');
    await act(async () => {
      await Promise.resolve();
    });
    expect(detailsCalls).toBe(1);
    expect(
      Array.from(document.querySelectorAll('button'))
        .filter((button) => button.textContent?.trim() === 'Детали')
        .every((button) => button.disabled),
    ).toBe(true);

    await act(async () => {
      resetRequest.resolve(
        jsonResponse({
          status: 'ok',
          seeded: { products: 2 },
          period: { from: '2025-12-01', to: '2025-12-07' },
        }),
      );
      await resetRequest.promise;
    });
    await act(async () => {
      detailsRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await detailsRequest.promise;
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Сбросить данные' })).toBeEnabled();
    });
  });

  it('preserves sales sort and expanded rows across route navigation', async () => {
    let detailsCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') {
        detailsCalls += 1;
        return Promise.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      }
      if (url === '/api/sales/3/details') {
        detailsCalls += 1;
        return Promise.resolve(jsonResponse(saleDetails(3, '2025-12-01', 55000)));
      }
      return mockReadableDashboard()(input, init);
    });

    const view = renderDashboard(initialData, '/operations');
    const dateHeader = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-table-thead th'),
    ).find((header) => header.textContent?.includes('Дата'));
    expect(dateHeader).toBeDefined();
    fireEvent.click(dateHeader!);
    fireEvent.click(dateHeader!);

    const expandIcons = document.querySelectorAll('.ant-table-row-expand-icon');
    fireEvent.click(expandIcons[0]);
    fireEvent.click(expandIcons[1]);
    await waitFor(() => {
      expect(document.querySelectorAll('.ant-table-expanded-row')).toHaveLength(2);
      expect(screen.getAllByText('Расходы').length).toBeGreaterThanOrEqual(2);
    });
    const saleRows = () =>
      Array.from(document.querySelectorAll('.ant-table-tbody > tr.ant-table-row'))
        .filter((row) => !row.closest('.ant-table-expanded-row'))
        .map((row) => row.textContent ?? '');
    expect(saleRows()[0]).toContain('OZ-002');
    expect(detailsCalls).toBe(2);

    view.navigate('/stock');
    expect(screen.getByText('Остатки на 07.12.2025')).toBeInTheDocument();
    view.navigate('/operations');

    expect(saleRows()[0]).toContain('OZ-002');
    expect(saleRows()[1]).toContain('OZ-001');
    expect(document.querySelectorAll('.ant-table-expanded-row')).toHaveLength(2);
    expect(screen.getAllByText('Расходы').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Партия').length).toBeGreaterThan(0);
    expect(detailsCalls).toBe(2);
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
    expect(firstLotRow).toHaveClass('expim-stock-row--used');
    expect(within(firstLotRow!).queryByText('израсходована')).not.toBeInTheDocument();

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
    expect(document.querySelector('.expim-sale-details-drawer')).not.toBeNull();
    expect(document.querySelectorAll('.expim-stat-tile').length).toBeGreaterThan(0);
    expect(document.querySelector('.expim-descriptions')).not.toBeNull();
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
    expect(screen.getByText('№1')).toBeInTheDocument();
    expect(screen.getByText('№2')).toBeInTheDocument();
    expect(screen.getByText('01.12.2025')).toBeInTheDocument();
    expect(screen.getByText('03.12.2025')).toBeInTheDocument();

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
    expect(document.querySelector('.expim-product-drawer')).not.toBeNull();
    expect(within(drawer).getByText('3 000,00 ₽')).toBeInTheDocument();
    expect(within(drawer).queryByText('2 400,00 ₽')).not.toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Детали' }));
    expect(onOpenSale).toHaveBeenCalledWith(1);
  });

  it('opens the product drawer from a keyboard-focusable product button', () => {
    const onOpenSale = vi.fn();
    render(
      <ProductsTable items={products} sales={sales} onOpenSale={onOpenSale} />,
    );

    const productButton = screen.getByRole('button', {
      name: 'Открыть продажи товара «Товар А»',
    });
    expect(productButton.tagName).toBe('BUTTON');
    productButton.focus();
    expect(productButton).toHaveFocus();
    fireEvent.click(productButton);

    expect(screen.getByText('Продажи товара «Товар А»')).toBeInTheDocument();
    expect(screen.queryByText('Продажи товара «Товар Б»')).not.toBeInTheDocument();
  });
});

describe('ProductsTable reset state', () => {
  it('blocks opening the product sales drawer while resetting', () => {
    const onOpenSale = vi.fn();
    render(
      <ProductsTable
        items={products}
        sales={sales}
        resetting
        onOpenSale={onOpenSale}
      />,
    );

    const productButton = screen.getByRole('button', {
      name: 'Открыть продажи товара «Товар А»',
    });
    expect(productButton).toBeDisabled();
    fireEvent.click(productButton);
    fireEvent.click(screen.getByText('A'));
    expect(screen.queryByText('Продажи товара «Товар А»')).not.toBeInTheDocument();
    expect(onOpenSale).not.toHaveBeenCalled();
  });

  it('disables sale details in an open product drawer while resetting', () => {
    const onOpenSale = vi.fn();
    const tree = (resetting: boolean) => (
      <ProductsTable
        items={products}
        sales={sales}
        resetting={resetting}
        onOpenSale={onOpenSale}
      />
    );
    const { rerender } = render(tree(false));
    fireEvent.click(
      screen.getByRole('button', { name: 'Открыть продажи товара «Товар А»' }),
    );
    const drawer = screen
      .getByText('Продажи товара «Товар А»')
      .closest('.ant-drawer') as HTMLElement;
    expect(within(drawer).getByRole('button', { name: 'Детали' })).toBeEnabled();

    rerender(tree(true));

    const detailsButton = within(drawer).getByRole('button', { name: 'Детали' });
    expect(detailsButton).toBeDisabled();
    fireEvent.click(detailsButton);
    expect(onOpenSale).not.toHaveBeenCalled();
  });
});

describe('ProductsTable stale state after open', () => {

  it('ignores row clicks and disables the product button while stale', () => {
    render(
      <ProductsTable items={products} sales={sales} stale onOpenSale={() => {}} />,
    );

    const productButton = screen.getByRole('button', {
      name: 'Открыть продажи товара «Товар А»',
    });
    expect(productButton).toBeDisabled();
    fireEvent.click(screen.getByText('Товар А'));
    expect(screen.queryByText('Продажи товара «Товар А»')).not.toBeInTheDocument();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const saleDetails = (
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

describe('SalesTable failure cache', () => {
  it('retries a failed detail load on re-expand and retains successful cache', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Ошибка деталей' } }, 500),
      )
      .mockResolvedValueOnce(jsonResponse(saleDetails(1, '2025-12-01', 55000)));

    const { container } = render(
      <SalesTable items={[sales[0]]} onOpenDetails={() => {}} />,
    );
    const toggle = () =>
      fireEvent.click(container.querySelector('.ant-table-row-expand-icon')!);

    toggle();
    expect(await screen.findByText('Ошибка деталей')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    toggle();
    toggle();
    await waitFor(() => {
      expect(screen.getByText('Комиссия')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    toggle();
    toggle();
    await waitFor(() => {
      expect(screen.getByText('Комиссия')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe('SalesTable stale requests', () => {
  it('ignores details resolved for an older items generation', async () => {
    const oldRequest = deferred<Response>();
    const freshRequest = deferred<Response>();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => oldRequest.promise)
      .mockImplementationOnce(() => freshRequest.promise);

    const { container, rerender } = render(
      <SalesTable items={[sales[0]]} onOpenDetails={() => {}} />,
    );
    fireEvent.click(container.querySelector('.ant-table-row-expand-icon')!);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    rerender(<SalesTable items={[{ ...sales[0] }]} onOpenDetails={() => {}} />);

    await act(async () => {
      oldRequest.resolve(jsonResponse(saleDetails(99, '2025-11-11', 11100)));
      await oldRequest.promise;
    });

    expect(screen.queryByText('11.11.2025')).not.toBeInTheDocument();
    expect(screen.queryByText('111,00 ₽')).not.toBeInTheDocument();

    fireEvent.click(container.querySelector('.ant-table-row-expand-icon')!);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      freshRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await freshRequest.promise;
    });

    await waitFor(() => {
      expect(screen.getByText('Комиссия')).toBeInTheDocument();
    });
    expect(screen.getByText('01.12.2025')).toBeInTheDocument();
    expect(screen.queryByText('11.11.2025')).not.toBeInTheDocument();
  });

  it('ignores an error from an older items generation', async () => {
    const oldRequest = deferred<Response>();
    const freshRequest = deferred<Response>();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => oldRequest.promise)
      .mockImplementationOnce(() => freshRequest.promise);

    const { container, rerender } = render(
      <SalesTable items={[sales[0]]} onOpenDetails={() => {}} />,
    );
    fireEvent.click(container.querySelector('.ant-table-row-expand-icon')!);

    rerender(<SalesTable items={[{ ...sales[0] }]} onOpenDetails={() => {}} />);

    await act(async () => {
      oldRequest.resolve(
        jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Старая ошибка' } }, 500),
      );
      await oldRequest.promise;
    });

    expect(screen.queryByText('Старая ошибка')).not.toBeInTheDocument();

    fireEvent.click(container.querySelector('.ant-table-row-expand-icon')!);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    await act(async () => {
      freshRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await freshRequest.promise;
    });
    await waitFor(() => {
      expect(screen.getByText('Комиссия')).toBeInTheDocument();
    });
  });
});

const initialData = {
  dashboard,
  products: { period: dashboard.period, items: products },
  marketplaces: { period: dashboard.period, items: marketplaces },
  receipts: { items: [] },
  sales: { items: sales },
  stock: stockData,
};

const refreshedPeriod = { from: '2025-12-02', to: '2025-12-07' };

function makeSnapshot(overrides: {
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

function mockDashboardFetch(stockHandler: () => Promise<Response>) {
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

function clickPickerDay(day: number) {
  const cells = Array.from(
    document.querySelectorAll('.ant-picker-panel')[0].querySelectorAll('.ant-picker-cell-in-view'),
  );
  const cell = cells.find((node) => node.textContent === String(day));
  expect(cell).toBeDefined();
  fireEvent.click(cell!);
}

function changePeriod(fromDay: number, toDay: number) {
  const range = document.querySelector<HTMLElement>('.app-header .ant-picker-range')!;
  fireEvent.mouseDown(range);
  fireEvent.click(range);
  clickPickerDay(fromDay);
  clickPickerDay(toDay);
}

describe('DashboardClient stock requests', () => {
  it('ignores a stale standalone stock lookup after a period refresh', async () => {
    const staleStock = deferred<Response>();
    let stockCalls = 0;
    const freshStock: StockResponse = {
      ...stockData,
      totals: { quantity_remaining: 4, value_kop: 280000 },
    };
    const fetchSpy = mockDashboardFetch(() => {
      stockCalls += 1;
      if (stockCalls === 1) return staleStock.promise;
      return Promise.resolve(jsonResponse(freshStock));
    });

    renderDashboard(initialData, '/stock');
    fireEvent.click(screen.getByRole('button', { name: 'На дату' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/stock?date=2025-12-07', expect.anything());
    });
    const applyStockDate = screen.getByRole('button', { name: 'На дату' });
    expect(applyStockDate).toBeDisabled();
    expect(applyStockDate).not.toHaveClass('ant-btn-loading');
    expect(applyStockDate.querySelector('.ant-btn-loading-icon')).toBeNull();
    await waitFor(() => {
      expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).not.toBeNull();
    });

    changePeriod(2, 7);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/snapshot?from=2025-12-02&to=2025-12-07&date=2025-12-07',
        expect.anything(),
      );
    });
    await waitFor(() => {
      expect(screen.getAllByText('2 800,00 ₽').length).toBeGreaterThan(0);
    });

    await act(async () => {
      staleStock.resolve(
        jsonResponse({ ...stockData, totals: { quantity_remaining: 99, value_kop: 99900 } }),
      );
      await staleStock.promise;
    });

    expect(screen.queryByText('999,00 ₽')).not.toBeInTheDocument();
    expect(screen.queryByText('99 шт')).not.toBeInTheDocument();
    expect(screen.getAllByText('2 800,00 ₽').length).toBeGreaterThan(0);
  });

  it('ignores a stale standalone stock error after a period refresh', async () => {
    const staleStock = deferred<Response>();
    let stockCalls = 0;
    const fetchSpy = mockDashboardFetch(() => {
      stockCalls += 1;
      if (stockCalls === 1) return staleStock.promise;
      return Promise.resolve(jsonResponse(stockData));
    });

    renderDashboard(initialData, '/stock');
    fireEvent.click(screen.getByRole('button', { name: 'На дату' }));

    changePeriod(2, 7);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/snapshot?from=2025-12-02&to=2025-12-07&date=2025-12-07',
        expect.anything(),
      );
    });
    expect(stockCalls).toBe(1);

    await act(async () => {
      staleStock.resolve(
        jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Старая ошибка остатков' } }, 500),
      );
      await staleStock.promise;
    });

    expect(screen.queryByText('Старая ошибка остатков')).not.toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить остатки')).not.toBeInTheDocument();
  });

  it('refreshes all read models with a single /api/snapshot request', async () => {
    const fetchSpy = mockDashboardFetch(() => Promise.resolve(jsonResponse(stockData)));

    renderDashboard(initialData);
    changePeriod(2, 7);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/snapshot?from=2025-12-02&to=2025-12-07&date=2025-12-07',
        expect.anything(),
      );
    });
    const urls = fetchSpy.mock.calls.map(([input]) => String(input));
    expect(urls).toEqual(['/api/snapshot?from=2025-12-02&to=2025-12-07&date=2025-12-07']);
  });

  it('shows the applied stock date label and keeps it after a failed lookup', async () => {
    let stockCalls = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.startsWith('/api/stock')) {
        stockCalls += 1;
        if (stockCalls === 1) {
          return Promise.resolve(
            jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Сбой остатков' } }, 500),
          );
        }
        return Promise.resolve(jsonResponse({ ...stockData, date: '2025-12-05' }));
      }
      return mockReadableDashboard()(input);
    });

    renderDashboard(initialData, '/stock');
    expect(screen.getByText('Остатки на 07.12.2025')).toBeInTheDocument();

    const picker = screen.getByLabelText('Дата остатков') as HTMLInputElement;
    const stockPicker = picker.closest('.ant-picker') as HTMLElement;
    fireEvent.mouseDown(stockPicker);
    fireEvent.click(stockPicker);
    clickPickerDay(5);
    expect(picker.value).toBe('05.12.2025');
    expect(screen.getByText('Остатки на 07.12.2025')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'На дату' }));
    expect(await screen.findByText('Сбой остатков')).toBeInTheDocument();
    expect(screen.getByText('Остатки на 07.12.2025')).toBeInTheDocument();
    expect(screen.queryByText('Остатки на 05.12.2025')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /На дату/ })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('button', { name: /На дату/ }));
    await waitFor(() => {
      expect(screen.getByText('Остатки на 05.12.2025')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith('/api/stock?date=2025-12-05', expect.anything());
  });

  it('preserves the stock table instance and scroll position after a failed stock lookup', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.startsWith('/api/stock')) {
        return Promise.resolve(
          jsonResponse(
            { error: { code: 'INTERNAL_ERROR', message: 'Сбой остатков' } },
            500,
          ),
        );
      }
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/stock');
    const scroller = document.querySelector('.ant-table-content') as HTMLElement;
    expect(scroller).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'На дату' }));
    await screen.findByText('Сбой остатков');

    expect(document.querySelector('.ant-table-content')).toBe(scroller);
    expect(screen.getByText('Остатки на 07.12.2025')).toBeInTheDocument();
    expect(screen.getAllByText('2 800,00 ₽').length).toBeGreaterThan(0);
  });

  it('resets the stock date picker to the applied date after a period refresh', async () => {
    mockDashboardFetch(() => Promise.resolve(jsonResponse(stockData)));

    renderDashboard(initialData, '/stock');

    const picker = screen.getByLabelText('Дата остатков') as HTMLInputElement;
    expect(picker.value).toBe('07.12.2025');

    const stockPicker = picker.closest('.ant-picker') as HTMLElement;
    fireEvent.mouseDown(stockPicker);
    fireEvent.click(stockPicker);
    clickPickerDay(5);
    expect(picker.value).toBe('05.12.2025');

    changePeriod(2, 7);

    await waitFor(() => {
      expect(picker!.value).toBe('07.12.2025');
    });
  });
});

function selectOption(
  label: string,
  optionText: string,
  root: Pick<typeof screen, 'getByLabelText'> = screen,
) {
  const combobox = root.getByLabelText(label);
  fireEvent.mouseDown(combobox);
  const option = screen.getByTitle(optionText);
  fireEvent.click(option);
}

describe('SaleFormModal', () => {
  it('shows the server error alert on insufficient stock and keeps the form open', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'INSUFFICIENT_STOCK',
            message:
              'Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт',
            details: { product_id: 2, date: '2025-12-08', required: 4, available: 3 },
          },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const onCancel = vi.fn();
    const onSuccess = vi.fn();

    render(
      <ConfigProvider>
        <App>
          <SaleFormModal
            open
            products={[products[1]]}
            defaultDate="2025-12-08"
            onCancel={onCancel}
            onSuccess={onSuccess}
          />
        </App>
      </ConfigProvider>,
    );

    selectOption('Площадка', 'Wildberries');
    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Цена продажи за единицу, ₽'), {
      target: { value: '1200' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Добавить продажу/ }));

    await screen.findByText(
      /Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт/,
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/sales',
      expect.objectContaining({ method: 'POST' }),
    );
    const [, init] = fetchSpy.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      marketplace: 'wb',
      occurred_at: '2025-12-08',
      product_id: 2,
      quantity: 4,
      unit_price_kop: 120000,
      expenses: {
        commission_kop: 0,
        logistics_kop: 0,
        advertising_kop: 0,
      },
    });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('DashboardClient reset', () => {
  it('resets demo data and refreshes all indicators with one snapshot request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/reset' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            status: 'ok',
            seeded: { products: 2 },
            period: { from: '2025-12-01', to: '2025-12-07' },
          }),
        );
      }
      if (url.startsWith('/api/snapshot')) return Promise.resolve(jsonResponse(makeSnapshot()));
      return Promise.resolve(jsonResponse({ error: { code: 'NOT_FOUND', message: 'Не найдено' } }, 404));
    });

    renderDashboard(initialData);

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    expect(
      await screen.findByText('Сбросить данные к тестовым из ТЗ?'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Да' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/snapshot?from=2025-12-01&to=2025-12-07&date=2025-12-07',
        expect.anything(),
      );
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/reset',
      expect.objectContaining({ method: 'POST' }),
    );
    const urls = fetchSpy.mock.calls.map(([input]) => String(input));
    expect(urls).toEqual([
      '/api/reset',
      '/api/snapshot?from=2025-12-01&to=2025-12-07&date=2025-12-07',
    ]);
  });

  it('visibly restores the seed period, KPI totals and sale rows on reset', async () => {
    const changedPeriod = { from: '2025-12-02', to: '2025-12-05' };
    const changedDashboard: DashboardResponse = {
      ...dashboard,
      period: changedPeriod,
      revenue_kop: 123456,
      cost_kop: 10000,
      expenses_kop: 1000,
      profit_kop: 112456,
      margin_pct: 91.09,
      stock: { as_of: '2025-12-05', quantity: 9, value_kop: 999900 },
    };
    const changedSales: SaleItem[] = [
      { ...sales[0], id: 99, sale_number: 'CHANGED-001', revenue_kop: 123456 },
    ];
    const changedInitial = {
      ...initialData,
      dashboard: changedDashboard,
      products: { period: changedPeriod, items: products },
      marketplaces: { period: changedPeriod, items: marketplaces },
      sales: { items: changedSales },
      stock: {
        ...stockData,
        date: '2025-12-05',
        totals: { quantity_remaining: 9, value_kop: 999900 },
      },
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/reset' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            status: 'ok',
            seeded: { products: 2 },
            period: { from: '2025-12-01', to: '2025-12-07' },
          }),
        );
      }
      if (url.startsWith('/api/snapshot')) return Promise.resolve(jsonResponse(makeSnapshot()));
      return Promise.resolve(
        jsonResponse({ error: { code: 'NOT_FOUND', message: 'Не найдено' } }, 404),
      );
    });

    const { navigate } = renderDashboard(changedInitial);
    const rangeInputs = Array.from(
      document.querySelectorAll<HTMLInputElement>('.app-header .ant-picker-range input'),
    );
    expect(rangeInputs[0].value).toBe('02.12.2025');
    expect(rangeInputs[1].value).toBe('05.12.2025');
    expect(screen.getByText('1 234,56 ₽')).toBeInTheDocument();
    expect(screen.getByText('1 124,56 ₽')).toBeInTheDocument();
    expect(screen.getByText('9 999,00 ₽')).toBeInTheDocument();

    navigate('/operations');
    expect(screen.getAllByText('CHANGED-001').length).toBeGreaterThan(0);
    expect(screen.queryByText('OZ-001')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));

    await waitFor(() => {
      expect(rangeInputs[0].value).toBe('01.12.2025');
    });
    expect(rangeInputs[1].value).toBe('07.12.2025');
    await waitFor(() => {
      expect(screen.getAllByText('OZ-001').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('CHANGED-001')).not.toBeInTheDocument();
    expect(screen.queryByText('1 234,56 ₽')).not.toBeInTheDocument();
    expect(screen.queryByText('1 124,56 ₽')).not.toBeInTheDocument();
    expect(screen.queryByText('9 999,00 ₽')).not.toBeInTheDocument();
    navigate('/');
    await waitFor(() => {
      expect(screen.getAllByText('6 900,00 ₽').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('1 610,00 ₽').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2 800,00 ₽').length).toBeGreaterThan(0);
  });

  it('shows the table spinner without a loading Retry button while the post-reset snapshot is pending', async () => {
    const snapshotRequest = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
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
      if (url.startsWith('/api/snapshot')) return snapshotRequest.promise;
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));

    const warningAlert = (
      await screen.findByText(
        'Данные могли измениться. Обновите показатели, чтобы продолжить.',
      )
    ).closest('.ant-alert') as HTMLElement;
    const retry = within(warningAlert).getByRole('button', { name: 'Повторить' });
    expect(retry).toBeDisabled();
    expect(retry).not.toHaveClass('ant-btn-loading');
    expect(retry.querySelector('.ant-btn-loading-icon')).toBeNull();
    const resetButton = screen.getByRole('button', { name: 'Сбросить данные' });
    expect(resetButton).toBeDisabled();
    expect(resetButton).not.toHaveClass('ant-btn-loading');
    expect(resetButton.querySelector('.ant-btn-loading-icon')).toBeNull();
    await waitFor(() => {
      expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).not.toBeNull();
    });

    await act(async () => {
      snapshotRequest.resolve(jsonResponse(makeSnapshot()));
      await snapshotRequest.promise;
    });
    await waitFor(() => {
      expect(
        screen.queryByText(
          'Данные могли измениться. Обновите показатели, чтобы продолжить.',
        ),
      ).not.toBeInTheDocument();
    });
  });

  it('shows exactly one loading indicator during reset POST and the following snapshot', async () => {
    const resetRequest = deferred<Response>();
    const snapshotRequest = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/reset' && init?.method === 'POST') return resetRequest.promise;
      if (url.startsWith('/api/snapshot')) return snapshotRequest.promise;
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));

    const resetButtonDuringPost = screen.getByRole('button', { name: 'Сбросить данные' });
    expect(resetButtonDuringPost).toBeDisabled();
    expect(resetButtonDuringPost.querySelector('.ant-spin-spinning')).not.toBeNull();
    expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).toBeNull();
    expect(visibleSpinCount()).toBe(1);

    const spinnerCounts: number[] = [];
    const observer = new MutationObserver(() => {
      spinnerCounts.push(visibleSpinCount());
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });

    await act(async () => {
      resetRequest.resolve(
        jsonResponse({
          status: 'ok',
          seeded: { products: 2 },
          period: { from: '2025-12-01', to: '2025-12-07' },
        }),
      );
      await resetRequest.promise;
    });

    await waitFor(() => {
      expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).not.toBeNull();
    });
    await act(async () => {
      await Promise.resolve();
    });
    observer.disconnect();
    expect(spinnerCounts.length).toBeGreaterThan(0);
    expect(spinnerCounts.every((count) => count === 1)).toBe(true);

    const resetButtonDuringSnapshot = screen.getByRole('button', { name: 'Сбросить данные' });
    expect(resetButtonDuringSnapshot).toBeDisabled();
    expect(resetButtonDuringSnapshot).not.toHaveClass('ant-btn-loading');
    expect(resetButtonDuringSnapshot.querySelector('.ant-btn-loading-icon')).toBeNull();
    expect(resetButtonDuringSnapshot.querySelector('.ant-spin-spinning')).toBeNull();
    expect(visibleSpinCount()).toBe(1);

    await act(async () => {
      snapshotRequest.resolve(jsonResponse(makeSnapshot()));
      await snapshotRequest.promise;
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Сбросить данные' })).toBeEnabled();
    });
  });

  it('preserves the selected sale sort across a reset snapshot refresh', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(mockReadableDashboard());

    renderDashboard(initialData, '/operations');
    const dateHeader = Array.from(
      document.querySelectorAll<HTMLElement>('.ant-table-thead th'),
    ).find((header) => header.textContent?.includes('Дата'));
    expect(dateHeader).toBeDefined();
    fireEvent.click(dateHeader!);
    fireEvent.click(dateHeader!);

    const saleRows = () =>
      Array.from(document.querySelectorAll('.ant-table-tbody tr.ant-table-row')).map(
        (row) => row.textContent ?? '',
      );
    await waitFor(() => {
      const rows = saleRows();
      expect(rows[0]).toContain('OZ-002');
      expect(rows[1]).toContain('OZ-001');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Сбросить данные' })).toBeEnabled();
    });

    const rows = saleRows();
    expect(rows[0]).toContain('OZ-002');
    expect(rows[1]).toContain('OZ-001');
  });
});

describe('DashboardClient single loading indicator', () => {
  it('does not show an expanded sale row spinner alongside the table spinner during a period change', async () => {
    const detailsRequest = deferred<Response>();
    const snapshotRequest = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') return detailsRequest.promise;
      if (url.startsWith('/api/snapshot')) return snapshotRequest.promise;
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    fireEvent.click(document.querySelector('.ant-table-row-expand-icon')!);

    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    expect(visibleSpinCount()).toBe(1);

    const spinnerCounts: number[] = [];
    const observer = new MutationObserver(() => {
      spinnerCounts.push(visibleSpinCount());
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    changePeriod(2, 7);

    await waitFor(() => {
      expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).not.toBeNull();
    });
    await act(async () => {
      await Promise.resolve();
    });
    observer.disconnect();
    expect(spinnerCounts.length).toBeGreaterThan(0);
    expect(spinnerCounts.every((count) => count === 1)).toBe(true);
    expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).toBeNull();
    expect(visibleSpinCount()).toBe(1);

    await act(async () => {
      detailsRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await detailsRequest.promise;
    });
    await act(async () => {
      snapshotRequest.resolve(jsonResponse(makeSnapshot()));
      await snapshotRequest.promise;
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Сбросить данные' })).toBeEnabled();
    });
  });

  it('does not show an expanded sale details spinner alongside the reset button spinner', async () => {
    const detailsRequest = deferred<Response>();
    const resetRequest = deferred<Response>();
    const snapshotRequest = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') return detailsRequest.promise;
      if (url === '/api/reset' && init?.method === 'POST') return resetRequest.promise;
      if (url.startsWith('/api/snapshot')) return snapshotRequest.promise;
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    fireEvent.click(document.querySelector('.ant-table-row-expand-icon')!);
    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    expect(visibleSpinCount()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));

    const resetButtonDuringPost = screen.getByRole('button', { name: 'Сбросить данные' });
    expect(resetButtonDuringPost).toBeDisabled();
    expect(resetButtonDuringPost.querySelector('.ant-spin-spinning')).not.toBeNull();
    expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).toBeNull();
    expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).toBeNull();
    expect(visibleSpinCount()).toBe(1);

    await act(async () => {
      resetRequest.resolve(
        jsonResponse({
          status: 'ok',
          seeded: { products: 2 },
          period: { from: '2025-12-01', to: '2025-12-07' },
        }),
      );
      await resetRequest.promise;
    });

    await waitFor(() => {
      expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).not.toBeNull();
    });
    const resetButtonDuringSnapshot = screen.getByRole('button', { name: 'Сбросить данные' });
    expect(resetButtonDuringSnapshot).toBeDisabled();
    expect(resetButtonDuringSnapshot.querySelector('.ant-spin-spinning')).toBeNull();
    expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).toBeNull();
    expect(visibleSpinCount()).toBe(1);

    await act(async () => {
      snapshotRequest.resolve(jsonResponse(makeSnapshot()));
      await snapshotRequest.promise;
    });
    await act(async () => {
      detailsRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await detailsRequest.promise;
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Сбросить данные' })).toBeEnabled();
    });
  });

  it('shows only one expanded sale details spinner when two sales are expanded', async () => {
    const firstDetails = deferred<Response>();
    const secondDetails = deferred<Response>();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') return firstDetails.promise;
      if (url === '/api/sales/3/details') return secondDetails.promise;
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    fireEvent.click(document.querySelectorAll('.ant-table-row-expand-icon')[0]);
    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    expect(visibleSpinCount()).toBe(1);

    fireEvent.click(document.querySelectorAll('.ant-table-row-expand-icon')[1]);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/sales/3/details', expect.anything());
    });
    expect(document.querySelectorAll('.ant-table-expanded-row')).toHaveLength(2);
    expect(document.querySelectorAll('.ant-table-expanded-row .ant-spin-spinning')).toHaveLength(1);
    expect(screen.getAllByText('Загрузка…')).toHaveLength(1);
    expect(visibleSpinCount()).toBe(1);

    await act(async () => {
      firstDetails.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await firstDetails.promise;
    });
    await act(async () => {
      secondDetails.resolve(jsonResponse(saleDetails(3, '2025-12-01', 55000)));
      await secondDetails.promise;
    });
    expect(document.querySelectorAll('.ant-table-expanded-row')).toHaveLength(2);
    expect(document.querySelectorAll('.ant-table-expanded-row .ant-spin-spinning')).toHaveLength(0);
    expect(screen.getAllByText('Комиссия').length).toBeGreaterThanOrEqual(2);
    expect(visibleSpinCount()).toBe(0);
  });

  it('reuses a pending inline details request when the sale drawer opens', async () => {
    const detailsRequest = deferred<Response>();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') return detailsRequest.promise;
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    fireEvent.click(document.querySelector('.ant-table-row-expand-icon')!);
    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    expect(visibleSpinCount()).toBe(1);
    const detailButtons = Array.from(document.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Детали',
    );
    expect(detailButtons.length).toBeGreaterThan(0);
    fireEvent.click(detailButtons[0]);
    expect(screen.getByText('Детализация продажи')).toBeInTheDocument();
    expect(document.querySelectorAll('.ant-table-expanded-row .ant-spin-spinning')).toHaveLength(0);
    expect(document.querySelector('.ant-drawer .ant-spin-spinning')).not.toBeNull();
    expect(visibleSpinCount()).toBe(1);
    expect(
      fetchSpy.mock.calls.filter(
        ([input]) => String(input) === '/api/sales/1/details',
      ),
    ).toHaveLength(1);

    await act(async () => {
      detailsRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await detailsRequest.promise;
    });
    const drawer = screen.getByText('Детализация продажи').closest('.ant-drawer') as HTMLElement;
    await waitFor(() => {
      expect(within(drawer).getByText('Расходы')).toBeInTheDocument();
    });
    expect(
      fetchSpy.mock.calls.filter(
        ([input]) => String(input) === '/api/sales/1/details',
      ),
    ).toHaveLength(1);
  });

  it('fetches fresh sale details when reopening the drawer after completion', async () => {
    let detailsCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') {
        detailsCalls += 1;
        if (detailsCalls === 1) {
          return Promise.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
        }
        return Promise.resolve(
          jsonResponse(
            { error: { code: 'NOT_FOUND', message: 'Продажа не найдена' } },
            404,
          ),
        );
      }
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    const clickDetails = () => {
      const button = Array.from(document.querySelectorAll('button')).find(
        (item) => item.textContent?.trim() === 'Детали',
      );
      expect(button).toBeDefined();
      fireEvent.click(button!);
    };

    clickDetails();
    const drawer = screen
      .getByText('Детализация продажи')
      .closest('.ant-drawer') as HTMLElement;
    await waitFor(() => {
      expect(within(drawer).getByText('Расходы')).toBeInTheDocument();
    });
    expect(detailsCalls).toBe(1);

    const closeButton = document.querySelector('.ant-drawer-close') as HTMLElement;
    expect(closeButton).not.toBeNull();
    fireEvent.click(closeButton);
    await act(async () => {
      await Promise.resolve();
    });
    expect(detailsCalls).toBe(1);

    clickDetails();
    await waitFor(() => {
      expect(screen.getByText('Продажа не найдена')).toBeInTheDocument();
    });
    expect(detailsCalls).toBe(2);

    const reopenCloseButton = document.querySelector('.ant-drawer-close') as HTMLElement;
    fireEvent.click(reopenCloseButton);
    await act(async () => {
      await Promise.resolve();
    });
  });

  it('keeps a single indicator when closing the drawer during a pending details request', async () => {
    const detailsRequest = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url === '/api/sales/1/details') return detailsRequest.promise;
      return mockReadableDashboard()(input, init);
    });

    renderDashboard(initialData, '/operations');
    fireEvent.click(document.querySelector('.ant-table-row-expand-icon')!);
    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    const detailsButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Детали',
    );
    fireEvent.click(detailsButton!);
    await waitFor(() => {
      expect(document.querySelector('.ant-drawer .ant-spin-spinning')).not.toBeNull();
    });
    expect(visibleSpinCount()).toBe(1);

    const spinnerCounts: number[] = [];
    const observer = new MutationObserver(() => {
      spinnerCounts.push(visibleSpinCount());
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    const closeButton = document.querySelector('.ant-drawer-close') as HTMLElement;
    expect(closeButton).not.toBeNull();
    fireEvent.click(closeButton);

    await waitFor(() => {
      expect(document.querySelector('.ant-table-expanded-row .ant-spin-spinning')).not.toBeNull();
    });
    await act(async () => {
      await Promise.resolve();
    });
    observer.disconnect();
    expect(spinnerCounts.length).toBeGreaterThan(0);
    expect(spinnerCounts.every((count) => count === 1)).toBe(true);
    expect(visibleSpinCount()).toBe(1);

    await act(async () => {
      detailsRequest.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
      await detailsRequest.promise;
    });
    await waitFor(() => {
      const expandedRow = document.querySelector('.ant-table-expanded-row') as HTMLElement | null;
      expect(expandedRow).not.toBeNull();
      expect(within(expandedRow!).getByText('Расходы')).toBeInTheDocument();
      expect(within(expandedRow!).getAllByText('Партия').length).toBeGreaterThan(0);
      expect(within(expandedRow!).queryByText('Загрузка…')).not.toBeInTheDocument();
    });
  });
});

describe('ReceiptFormModal', () => {
  it('validates required fields within each Form.Item and does not submit an empty form', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <ConfigProvider>
        <App>
          <ReceiptFormModal
            open
            products={products}
            defaultDate="2025-12-08"
            onCancel={() => {}}
            onSuccess={() => {}}
          />
        </App>
      </ConfigProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Добавить поступление/ }));

    const productField = screen
      .getByLabelText('Товар')
      .closest('.ant-form-item') as HTMLElement;
    expect(await within(productField).findByText('Выберите товар')).toBeInTheDocument();
    expect(productField).toHaveClass('ant-form-item-has-error');
    expect(
      within(screen.getByLabelText('Дата поступления').closest('.ant-form-item') as HTMLElement)
        .queryByText('Выберите товар'),
    ).not.toBeInTheDocument();

    const costField = screen
      .getByLabelText('Цена закупки за единицу, ₽')
      .closest('.ant-form-item') as HTMLElement;
    expect(
      await within(costField).findByText('Введите цену закупки за единицу'),
    ).toBeInTheDocument();
    expect(costField).toHaveClass('ant-form-item-has-error');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('validates required fields within each Form.Item in SaleFormModal', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderSaleModal();

    fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));

    const marketplaceField = screen
      .getByLabelText('Площадка')
      .closest('.ant-form-item') as HTMLElement;
    expect(
      await within(marketplaceField).findByText('Выберите площадку'),
    ).toBeInTheDocument();
    expect(marketplaceField).toHaveClass('ant-form-item-has-error');

    const productField = screen
      .getByLabelText('Товар')
      .closest('.ant-form-item') as HTMLElement;
    expect(await within(productField).findByText('Выберите товар')).toBeInTheDocument();
    expect(productField).toHaveClass('ant-form-item-has-error');

    const priceField = screen
      .getByLabelText('Цена продажи за единицу, ₽')
      .closest('.ant-form-item') as HTMLElement;
    expect(
      await within(priceField).findByText('Введите цену продажи за единицу'),
    ).toBeInTheDocument();
    expect(priceField).toHaveClass('ant-form-item-has-error');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

function renderInApp(ui: React.ReactElement) {
  return render(
    <ConfigProvider>
      <App>{ui}</App>
    </ConfigProvider>,
  );
}

function renderPageForPath(path: string) {
  if (path === '/products') return <ProductsPage />;
  if (path === '/marketplaces') return <MarketplacesPage />;
  if (path === '/operations') return <OperationsPage />;
  if (path === '/stock') return <StockPage />;
  return <OverviewPage />;
}

function renderDashboard(initialData: InitialDashboardData, initialPath = '/') {
  mockPathname = initialPath;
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
      mockPathname = path;
      result.rerender(tree(path));
    },
  };
}

function renderSaleModal(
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

function renderReceiptModal(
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

describe('SaleFormModal reopen reset', () => {
  it('clears the draft and applies the new default date on reopen', async () => {
    const onCancel = vi.fn();
    const onSuccess = vi.fn();
    const tree = (open: boolean, defaultDate: string) => (
      <ConfigProvider>
        <App>
          <SaleFormModal
            open={open}
            products={[products[1]]}
            defaultDate={defaultDate}
            onCancel={onCancel}
            onSuccess={onSuccess}
          />
        </App>
      </ConfigProvider>
    );
    const { rerender } = render(tree(true, '2025-12-08'));

    selectOption('Площадка', 'Wildberries');
    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Цена продажи за единицу, ₽'), {
      target: { value: '1200' },
    });
    fireEvent.change(screen.getByLabelText('Номер продажи'), { target: { value: 'WB-1' } });
    fireEvent.change(screen.getByLabelText('Комиссия, ₽'), { target: { value: '10' } });

    rerender(tree(false, '2025-12-08'));
    rerender(tree(true, '2025-12-09'));

    await waitFor(() => {
      expect(screen.getByLabelText('Дата продажи')).toHaveValue('09.12.2025');
    });
    expect(screen.getByLabelText('Количество')).toHaveValue('1');
    expect(screen.getByLabelText('Цена продажи за единицу, ₽')).toHaveValue('');
    expect(screen.getByLabelText('Номер продажи')).toHaveValue('');
    expect(screen.getByLabelText('Комиссия, ₽')).toHaveValue('0');
    expect(screen.queryByTitle('Товар Б (B)')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Wildberries')).not.toBeInTheDocument();
  });
});

describe('Form presentation', () => {
  it('groups receipt fields into branded sections and shows comma hint', () => {
    renderReceiptModal();

    expect(screen.getByText('Товар и количество')).toHaveClass('expim-form-section-label');
    expect(screen.getByText('Документ')).toHaveClass('expim-form-section-label');
    expect(
      screen.getByText('Дробную часть можно ввести через запятую: 12,34'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Количество')).toBeInTheDocument();
    expect(screen.getByLabelText('Цена закупки за единицу, ₽')).toBeInTheDocument();
  });

  it('groups sale fields into product and expense sections', () => {
    renderSaleModal();

    expect(screen.getByText('Товар и цена')).toHaveClass('expim-form-section-label');
    expect(screen.getByText('Расходы')).toHaveClass('expim-form-section-label');
    expect(
      screen.getByText('Суммы можно вводить с запятой; пустое поле считается нулём.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Комиссия, ₽')).toBeInTheDocument();
    expect(screen.getByLabelText('Цена продажи за единицу, ₽')).toBeInTheDocument();
  });
});

describe('ReceiptFormModal reopen reset', () => {
  it('clears the draft and applies the new default date on reopen', async () => {
    const onCancel = vi.fn();
    const onSuccess = vi.fn();
    const tree = (open: boolean, defaultDate: string) => (
      <ConfigProvider>
        <App>
          <ReceiptFormModal
            open={open}
            products={[products[1]]}
            defaultDate={defaultDate}
            onCancel={onCancel}
            onSuccess={onSuccess}
          />
        </App>
      </ConfigProvider>
    );
    const { rerender } = render(tree(true, '2025-12-08'));

    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Цена закупки за единицу, ₽'), {
      target: { value: '500' },
    });
    fireEvent.change(screen.getByLabelText('Номер поступления'), { target: { value: 'P-1' } });
    fireEvent.change(screen.getByLabelText('Поставщик'), { target: { value: 'Поставщик 1' } });

    rerender(tree(false, '2025-12-08'));
    rerender(tree(true, '2025-12-09'));

    await waitFor(() => {
      expect(screen.getByLabelText('Дата поступления')).toHaveValue('09.12.2025');
    });
    expect(screen.getByLabelText('Количество')).toHaveValue('1');
    expect(screen.getByLabelText('Цена закупки за единицу, ₽')).toHaveValue('');
    expect(screen.getByLabelText('Номер поступления')).toHaveValue('');
    expect(screen.getByLabelText('Поставщик')).toHaveValue('');
    expect(screen.queryByTitle('Товар Б (B)')).not.toBeInTheDocument();
  });
});

describe('SaleFormModal double submit guard', () => {
  it('ignores a second submit while the first request is pending', async () => {
    const pending = deferred<Response>();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValue(pending.promise);
    const onSuccess = vi.fn();
    renderSaleModal({ onSuccess });

    selectOption('Площадка', 'Wildberries');
    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Цена продажи за единицу, ₽'), {
      target: { value: '1200' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
    const form = document.getElementById('sale-form') as HTMLFormElement;
    fireEvent.submit(form);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(jsonResponse({ ok: true }, 201));
      await pending.promise;
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe('ReceiptFormModal double submit guard', () => {
  it('ignores a second submit while the first request is pending', async () => {
    const pending = deferred<Response>();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValue(pending.promise);
    const onSuccess = vi.fn();
    renderReceiptModal({ onSuccess });

    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Цена закупки за единицу, ₽'), {
      target: { value: '500' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить поступление' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
    const form = document.getElementById('receipt-form') as HTMLFormElement;
    fireEvent.submit(form);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(jsonResponse({ ok: true }, 201));
      await pending.promise;
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe('Russian decimal separator in money fields', () => {
  it.each(['12,34', '12.34'])(
    'parses %s in SaleFormModal as rubles and sends the exact API payload',
    async (value) => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }, 201));
      const onSuccess = vi.fn();
      renderSaleModal({ onSuccess });

      selectOption('Площадка', 'Wildberries');
      selectOption('Товар', 'Товар Б (B)');
      const price = screen.getByLabelText('Цена продажи за единицу, ₽') as HTMLInputElement;
      fireEvent.change(price, { target: { value } });
      fireEvent.blur(price);
      expect(price).toHaveValue(value);
      fireEvent.change(screen.getByLabelText('Комиссия, ₽'), { target: { value: '1,23' } });
      fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));

      await waitFor(() => expect(onSuccess).toHaveBeenCalled());
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('/api/sales');
      expect(JSON.parse(String(init?.body))).toEqual({
        marketplace: 'wb',
        occurred_at: '2025-12-08',
        product_id: 2,
        quantity: 1,
        unit_price_kop: 1234,
        expenses: {
          commission_kop: 123,
          logistics_kop: 0,
          advertising_kop: 0,
        },
      });
    },
  );

  it.each(['12,34', '12.34'])(
    'parses %s in ReceiptFormModal as rubles and sends the exact API payload',
    async (value) => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }, 201));
      const onSuccess = vi.fn();
      renderReceiptModal({ onSuccess });

      selectOption('Товар', 'Товар Б (B)');
      fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '2' } });
      const cost = screen.getByLabelText('Цена закупки за единицу, ₽') as HTMLInputElement;
      fireEvent.change(cost, { target: { value } });
      fireEvent.blur(cost);
      expect(cost).toHaveValue(value);
      fireEvent.change(screen.getByLabelText('Номер поступления'), {
        target: { value: ' P-1 ' },
      });
      fireEvent.change(screen.getByLabelText('Поставщик'), {
        target: { value: ' Поставщик 1 ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Добавить поступление' }));

      await waitFor(() => expect(onSuccess).toHaveBeenCalled());
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('/api/receipts');
      expect(JSON.parse(String(init?.body))).toEqual({
        receipt_number: 'P-1',
        supplier: 'Поставщик 1',
        occurred_at: '2025-12-08',
        product_id: 2,
        quantity: 2,
        unit_cost_kop: 1234,
      });
    },
  );
});

function mockReadableDashboard(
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

describe('DashboardClient reset fencing', () => {
  it('invalidates a pending stock lookup at reset start and disables stock controls', async () => {
    const staleStock = deferred<Response>();
    const resetRequest = deferred<Response>();
    let stockCalls = 0;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        if (url === '/api/reset') return resetRequest.promise;
        if (url.startsWith('/api/stock')) {
          stockCalls += 1;
          if (stockCalls === 1) return staleStock.promise;
        }
        return mockReadableDashboard()(input, init);
      });

    renderDashboard(initialData, '/stock');
    fireEvent.click(screen.getByRole('button', { name: 'На дату' }));
    await waitFor(() => {
      expect(stockCalls).toBe(1);
    });
    await waitFor(() => {
      expect(document.querySelector('.ant-table-wrapper .ant-spin-spinning')).not.toBeNull();
    });
    expect(visibleSpinCount()).toBe(1);

    const spinnerCounts: number[] = [];
    const observer = new MutationObserver(() => {
      spinnerCounts.push(visibleSpinCount());
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Дата остатков')).toBeDisabled();
    });
    await act(async () => {
      await Promise.resolve();
    });
    observer.disconnect();
    expect(spinnerCounts.length).toBeGreaterThan(0);
    expect(spinnerCounts.every((count) => count === 1)).toBe(true);
    expect(screen.getByText('На дату').closest('button')).toBeDisabled();

    await act(async () => {
      staleStock.resolve(
        jsonResponse({
          ...stockData,
          date: '2025-12-05',
          totals: { quantity_remaining: 99, value_kop: 99900 },
        }),
      );
      await staleStock.promise;
    });
    expect(screen.queryByText('999,00 ₽')).not.toBeInTheDocument();
    expect(screen.queryByText('99 шт')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Дата остатков')).toHaveValue('07.12.2025');

    await act(async () => {
      resetRequest.resolve(
        jsonResponse({
          status: 'ok',
          seeded: { products: 2 },
          period: { from: '2025-12-01', to: '2025-12-07' },
        }),
      );
      await resetRequest.promise;
    });
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/snapshot?from=2025-12-01&to=2025-12-07&date=2025-12-07',
        expect.anything(),
      );
    });
  });

  it('keeps the old period when the post-reset refresh fails, gates drilldowns, and restores seed on Retry', async () => {
    const initialPeriod = { from: '2025-12-02', to: '2025-12-07' };
    const initialWithPeriod = {
      ...initialData,
      dashboard: { ...dashboard, period: initialPeriod },
      products: { ...initialData.products, period: initialPeriod },
      marketplaces: { ...initialData.marketplaces, period: initialPeriod },
    };
    let failReads = true;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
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
        if (failReads && url.startsWith('/api/snapshot')) {
          return Promise.resolve(
            jsonResponse(
              { error: { code: 'INTERNAL_ERROR', message: 'Сбой загрузки' } },
              500,
            ),
          );
        }
        if (url.startsWith('/api/sales/') && url.endsWith('/details')) {
          return Promise.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
        }
        return mockReadableDashboard()(input, init);
      });

    const { navigate } = renderDashboard(initialWithPeriod);
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить данные' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Да' }));

    expect(await screen.findByText('Сбой загрузки')).toBeInTheDocument();
    expect(
      screen.getByText('Данные могли измениться. Обновите показатели, чтобы продолжить.'),
    ).toBeInTheDocument();
    const rangeInputs = Array.from(
      document.querySelectorAll<HTMLInputElement>('.app-header .ant-picker-range input'),
    );
    expect(rangeInputs[0].value).toBe('02.12.2025');
    expect(rangeInputs[1].value).toBe('07.12.2025');
    expect(screen.getByRole('button', { name: 'Добавить продажу' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Добавить поступление' })).toBeDisabled();

    navigate('/operations');
    expect(screen.getAllByText('OZ-001').length).toBeGreaterThan(0);
    const detailsButtons = Array.from(document.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Детали',
    );
    expect(detailsButtons.length).toBeGreaterThan(0);
    expect(detailsButtons.every((button) => button.disabled)).toBe(true);
    expect(
      document.querySelector(
        '.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)',
      ),
    ).toBeNull();

    const retryButtons = screen.getAllByRole('button', { name: 'Повторить' });
    expect(retryButtons.length).toBe(2);
    expect(retryButtons.every((button) => (button as HTMLButtonElement).disabled)).toBe(false);

    failReads = false;
    fireEvent.click(retryButtons[0]);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/snapshot?from=2025-12-01&to=2025-12-07&date=2025-12-07',
        expect.anything(),
      );
    });
    await waitFor(() => {
      expect(rangeInputs[0].value).toBe('01.12.2025');
    });
    expect(rangeInputs[1].value).toBe('07.12.2025');
    await waitFor(() => {
      expect(screen.queryByText('Сбой загрузки')).not.toBeInTheDocument();
      expect(
        screen.queryByText('Данные могли измениться. Обновите показатели, чтобы продолжить.'),
      ).not.toBeInTheDocument();
    });
    const restoredDetails = Array.from(document.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Детали',
    );
    expect(restoredDetails.length).toBeGreaterThan(0);
    expect(restoredDetails.every((button) => !button.disabled)).toBe(true);
    expect(
      document.querySelector(
        '.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)',
      ),
    ).not.toBeNull();
  });

  it('uses the latest applied stock date when refreshing after a write', async () => {
    const stockLookup = deferred<Response>();
    const saleWrite = deferred<Response>();
    const stockRequests: string[] = [];
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        if (url === '/api/sales' && init?.method === 'POST') return saleWrite.promise;
        if (url.startsWith('/api/stock')) {
          stockRequests.push(url);
          if (stockRequests.length === 1) return stockLookup.promise;
        }
        return mockReadableDashboard()(input, init);
      });

    renderDashboard(initialData, '/stock');
    const picker = screen.getByLabelText('Дата остатков') as HTMLInputElement;
    const stockPicker = picker.closest('.ant-picker') as HTMLElement;
    fireEvent.mouseDown(stockPicker);
    fireEvent.click(stockPicker);
    clickPickerDay(5);
    fireEvent.click(screen.getByRole('button', { name: 'На дату' }));
    await waitFor(() => expect(stockRequests).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));
    const modal = document
      .getElementById('sale-form')!
      .closest('.ant-modal') as HTMLElement;
    const modalQueries = within(modal);
    selectOption('Площадка', 'Wildberries', modalQueries);
    selectOption('Товар', 'Товар Б (B)', modalQueries);
    fireEvent.change(modalQueries.getByLabelText('Цена продажи за единицу, ₽'), {
      target: { value: '100' },
    });
    fireEvent.click(modalQueries.getByRole('button', { name: 'Добавить продажу' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/sales',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    await act(async () => {
      stockLookup.resolve(jsonResponse({ ...stockData, date: '2025-12-05' }));
      await stockLookup.promise;
    });
    await waitFor(() => expect(screen.getByLabelText('Дата остатков')).toHaveValue('05.12.2025'));

    await act(async () => {
      saleWrite.resolve(jsonResponse({ ok: true }, 201));
      await saleWrite.promise;
    });
    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([input]) =>
            String(input) ===
            '/api/snapshot?from=2025-12-01&to=2025-12-07&date=2025-12-05',
        ),
      ).toBe(true);
    });
    expect(stockRequests.filter((url) => url === '/api/stock?date=2025-12-05')).toHaveLength(1);
  });
});

const QUANTITY_ERROR = 'Количество должно быть целым числом от 1 до 1 000 000';

function fieldItem(label: string): HTMLElement {
  return screen.getByLabelText(label).closest('.ant-form-item') as HTMLElement;
}

function visibleSpinCount(): number {
  return Array.from(document.querySelectorAll('.ant-spin-spinning')).filter(
    (element) => !element.closest('.ant-tabs-content-hidden, .ant-tabs-tabpane-hidden'),
  ).length;
}

async function expectFieldError(label: string, message: string): Promise<void> {
  const item = fieldItem(label);
  expect(await within(item).findByText(message)).toBeInTheDocument();
  expect(item).toHaveClass('ant-form-item-has-error');
}

describe('Form raw numeric validation', () => {
  it.each(['1,5', '1,0000000000000001', '0', '-1', '1000001'])(
    'SaleFormModal rejects quantity %s on blur then submit without posting',
    async (value) => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }, 201));
      renderSaleModal();

      selectOption('Площадка', 'Wildberries');
      selectOption('Товар', 'Товар Б (B)');
      fireEvent.change(screen.getByLabelText('Цена продажи за единицу, ₽'), {
        target: { value: '1200' },
      });
      const quantity = screen.getByLabelText('Количество') as HTMLInputElement;
      fireEvent.change(quantity, { target: { value } });
      fireEvent.blur(quantity);
      expect(quantity).toHaveValue(value);
      fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));

      await expectFieldError('Количество', QUANTITY_ERROR);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it.each(['1,5', '1,0000000000000001', '0', '-1', '1000001'])(
    'ReceiptFormModal rejects quantity %s on blur then submit without posting',
    async (value) => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }, 201));
      renderReceiptModal();

      selectOption('Товар', 'Товар Б (B)');
      fireEvent.change(screen.getByLabelText('Цена закупки за единицу, ₽'), {
        target: { value: '500' },
      });
      const quantity = screen.getByLabelText('Количество') as HTMLInputElement;
      fireEvent.change(quantity, { target: { value } });
      fireEvent.blur(quantity);
      expect(quantity).toHaveValue(value);
      fireEvent.click(screen.getByRole('button', { name: 'Добавить поступление' }));

      await expectFieldError('Количество', QUANTITY_ERROR);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['-5', 'Цена не может быть отрицательной'],
    ['-0,001', 'Цена не может быть отрицательной'],
    ['12,345', 'Введите число не более чем с двумя знаками после запятой'],
    ['10000000,001', 'Цена не может быть больше 10 000 000 ₽'],
  ])(
    'SaleFormModal rejects price %s on blur then submit without clamping or rounding',
    async (value, message) => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }, 201));
      renderSaleModal();

      selectOption('Площадка', 'Wildberries');
      selectOption('Товар', 'Товар Б (B)');
      const price = screen.getByLabelText('Цена продажи за единицу, ₽') as HTMLInputElement;
      fireEvent.change(price, { target: { value } });
      fireEvent.blur(price);
      expect(price).toHaveValue(value);
      fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));

      await expectFieldError('Цена продажи за единицу, ₽', message);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['-5', 'Цена не может быть отрицательной'],
    ['-0,001', 'Цена не может быть отрицательной'],
    ['12,345', 'Введите число не более чем с двумя знаками после запятой'],
    ['10000000,001', 'Цена не может быть больше 10 000 000 ₽'],
  ])(
    'ReceiptFormModal rejects unit cost %s on blur then submit without clamping or rounding',
    async (value, message) => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }, 201));
      renderReceiptModal();

      selectOption('Товар', 'Товар Б (B)');
      const cost = screen.getByLabelText('Цена закупки за единицу, ₽') as HTMLInputElement;
      fireEvent.change(cost, { target: { value } });
      fireEvent.blur(cost);
      expect(cost).toHaveValue(value);
      fireEvent.click(screen.getByRole('button', { name: 'Добавить поступление' }));

      await expectFieldError('Цена закупки за единицу, ₽', message);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['-5', 'Сумма не может быть отрицательной'],
    ['-1', 'Сумма не может быть отрицательной'],
    ['-0,001', 'Сумма не может быть отрицательной'],
    ['12,345', 'Введите число не более чем с двумя знаками после запятой'],
    ['10000000,001', 'Сумма не может быть больше 10 000 000 ₽'],
  ])(
    'SaleFormModal rejects optional expense %s on blur then submit without clamping',
    async (value, message) => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }, 201));
      renderSaleModal();

      selectOption('Площадка', 'Wildberries');
      selectOption('Товар', 'Товар Б (B)');
      fireEvent.change(screen.getByLabelText('Цена продажи за единицу, ₽'), {
        target: { value: '1200' },
      });
      const commission = screen.getByLabelText('Комиссия, ₽') as HTMLInputElement;
      fireEvent.change(commission, { target: { value } });
      fireEvent.blur(commission);
      expect(commission).toHaveValue(value);
      fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));

      await expectFieldError('Комиссия, ₽', message);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it('SaleFormModal treats a cleared optional expense as 0', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ ok: true }, 201));
    const onSuccess = vi.fn();
    renderSaleModal({ onSuccess });

    selectOption('Площадка', 'Wildberries');
    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Цена продажи за единицу, ₽'), {
      target: { value: '1200' },
    });
    const commission = screen.getByLabelText('Комиссия, ₽') as HTMLInputElement;
    fireEvent.change(commission, { target: { value: '5' } });
    fireEvent.change(commission, { target: { value: '' } });
    fireEvent.blur(commission);
    expect(commission).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/sales');
    expect(JSON.parse(String(init?.body))).toEqual({
      marketplace: 'wb',
      occurred_at: '2025-12-08',
      product_id: 2,
      quantity: 1,
      unit_price_kop: 120000,
      expenses: {
        commission_kop: 0,
        logistics_kop: 0,
        advertising_kop: 0,
      },
    });
  });
});

describe('DashboardClient stale view after committed sale', () => {
  it('keeps old rows but blocks drilldowns when snapshot refresh fails, then Retry restores them', async () => {
    let failSnapshot = true;
    const snapshotCalls: string[] = [];
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        if (url === '/api/sales' && init?.method === 'POST') {
          return Promise.resolve(jsonResponse({ ok: true }, 201));
        }
        if (url.startsWith('/api/snapshot')) {
          snapshotCalls.push(url);
          if (failSnapshot) {
            return Promise.resolve(
              jsonResponse(
                { error: { code: 'INTERNAL_ERROR', message: 'Сбой снапшота' } },
                500,
              ),
            );
          }
          return Promise.resolve(jsonResponse(makeSnapshot()));
        }
        if (url.startsWith('/api/sales/') && url.endsWith('/details')) {
          return Promise.resolve(jsonResponse(saleDetails(1, '2025-12-01', 55000)));
        }
        return Promise.resolve(
          jsonResponse({ error: { code: 'NOT_FOUND', message: 'Не найдено' } }, 404),
        );
      });

    const { navigate } = renderDashboard(initialData, '/products');
    fireEvent.click(screen.getByLabelText('Открыть продажи товара «Товар А»'));
    expect(screen.getByText('Продажи товара «Товар А»')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));
    const modal = document
      .getElementById('sale-form')!
      .closest('.ant-modal') as HTMLElement;
    const modalQueries = within(modal);
    selectOption('Площадка', 'Wildberries', modalQueries);
    selectOption('Товар', 'Товар Б (B)', modalQueries);
    fireEvent.change(modalQueries.getByLabelText('Цена продажи за единицу, ₽'), {
      target: { value: '100' },
    });
    fireEvent.click(modalQueries.getByRole('button', { name: 'Добавить продажу' }));

    expect(
      await screen.findByText('Данные могли измениться. Обновите показатели, чтобы продолжить.'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Сбой снапшота')).toBeInTheDocument();
    expect(snapshotCalls).toEqual([
      '/api/snapshot?from=2025-12-01&to=2025-12-07&date=2025-12-07',
    ]);

    await waitFor(() => {
      expect(screen.queryByText('Продажи товара «Товар А»')).not.toBeInTheDocument();
    });
    expect(
      screen.getByLabelText('Открыть продажи товара «Товар А»'),
    ).toBeDisabled();

    navigate('/operations');
    expect(screen.getAllByText('OZ-001').length).toBeGreaterThan(0);
    const detailsButtons = Array.from(document.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Детали',
    );
    expect(detailsButtons.length).toBeGreaterThan(0);
    expect(detailsButtons.every((button) => button.disabled)).toBe(true);
    expect(
      document.querySelector(
        '.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)',
      ),
    ).toBeNull();

    const warningText = screen.getByText(
      'Данные могли измениться. Обновите показатели, чтобы продолжить.',
    );
    const warningAlert = warningText.closest('.ant-alert') as HTMLElement;
    const staleRetry = within(warningAlert).getByRole('button', { name: 'Повторить' });

    failSnapshot = false;
    fireEvent.click(staleRetry);

    await waitFor(() => {
      expect(snapshotCalls).toHaveLength(2);
    });
    await waitFor(() => {
      expect(
        screen.queryByText('Данные могли измениться. Обновите показатели, чтобы продолжить.'),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('Сбой снапшота')).not.toBeInTheDocument();
    });
    const restoredDetails = Array.from(document.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'Детали',
    );
    expect(restoredDetails.length).toBeGreaterThan(0);
    expect(restoredDetails.every((button) => !button.disabled)).toBe(true);
    const expandIcon = document.querySelector(
      '.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)',
    );
    expect(expandIcon).not.toBeNull();
    fireEvent.click(expandIcon!);
    await waitFor(() => {
      expect(screen.getByText('Комиссия')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith('/api/sales/1/details', expect.anything());
  });
});
describe('Modal open transition preserves drafts on prop updates', () => {
  it('keeps SaleFormModal draft and error when products/defaultDate change while open', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 'INSUFFICIENT_STOCK', message: 'Недостаточно остатка' },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const onCancel = vi.fn();
    const onSuccess = vi.fn();
    const tree = (productsProp: ProductReportItem[], defaultDate: string) => (
      <ConfigProvider>
        <App>
          <SaleFormModal
            open
            products={productsProp}
            defaultDate={defaultDate}
            onCancel={onCancel}
            onSuccess={onSuccess}
          />
        </App>
      </ConfigProvider>
    );
    const { rerender } = render(tree([products[1]], '2025-12-08'));

    selectOption('Площадка', 'Wildberries');
    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Цена продажи за единицу, ₽'), {
      target: { value: '1200' },
    });
    fireEvent.change(screen.getByLabelText('Номер продажи'), { target: { value: 'WB-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить продажу' }));
    expect(await screen.findByText('Недостаточно остатка')).toBeInTheDocument();

    rerender(tree([{ ...products[1] }], '2025-12-09'));

    expect(screen.getByText('Недостаточно остатка')).toBeInTheDocument();
    expect(screen.getByLabelText('Дата продажи')).toHaveValue('08.12.2025');
    expect(screen.getByLabelText('Количество')).toHaveValue('4');
    expect(screen.getByLabelText('Цена продажи за единицу, ₽')).toHaveValue('1200');
    expect(screen.getByLabelText('Номер продажи')).toHaveValue('WB-1');
    expect(screen.getAllByTitle('Товар Б (B)').length).toBeGreaterThan(0);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('keeps ReceiptFormModal draft and server error when products/defaultDate change while open', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 'PRODUCT_NOT_FOUND', message: 'Ошибка сервера при поступлении' },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const onCancel = vi.fn();
    const onSuccess = vi.fn();
    const tree = (productsProp: ProductReportItem[], defaultDate: string) => (
      <ConfigProvider>
        <App>
          <ReceiptFormModal
            open
            products={productsProp}
            defaultDate={defaultDate}
            onCancel={onCancel}
            onSuccess={onSuccess}
          />
        </App>
      </ConfigProvider>
    );
    const { rerender } = render(tree([products[1]], '2025-12-08'));

    selectOption('Товар', 'Товар Б (B)');
    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Цена закупки за единицу, ₽'), {
      target: { value: '500' },
    });
    fireEvent.change(screen.getByLabelText('Поставщик'), { target: { value: 'ООО Ромашка' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить поступление' }));
    expect(await screen.findByText('Ошибка сервера при поступлении')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/receipts',
      expect.objectContaining({ method: 'POST' }),
    );

    rerender(tree([{ ...products[1] }], '2025-12-09'));

    expect(screen.getByText('Ошибка сервера при поступлении')).toBeInTheDocument();
    expect(screen.getByLabelText('Дата поступления')).toHaveValue('08.12.2025');
    expect(screen.getByLabelText('Количество')).toHaveValue('3');
    expect(screen.getByLabelText('Цена закупки за единицу, ₽')).toHaveValue('500');
    expect(screen.getByLabelText('Поставщик')).toHaveValue('ООО Ромашка');
    expect(screen.getAllByTitle('Товар Б (B)').length).toBeGreaterThan(0);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
