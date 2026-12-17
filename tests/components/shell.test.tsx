// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setupDomEnvironment } from './test-utils';
import { readFileSync } from 'node:fs';
import dayjs from 'dayjs';
import { AppFooter } from '@/components/AppFooter';
import { AppHeader } from '@/components/AppHeader';
import { ExpimLogo } from '@/components/brand/ExpimLogo';
import { Sidebar } from '@/components/Sidebar';
import { EXPIM_COLORS, EXPIM_THEME } from '@/lib/theme';
import {
  changePeriod,
  deferred,
  initialData,
  jsonResponse,
  mockDashboardFetch,
  mockReadableDashboard,
  renderDashboard,
  saleDetails,
  stockData,
} from './test-utils';

vi.mock('next/navigation', async () => {
  const utils = await import('./test-utils');
  return { usePathname: () => utils.getMockPathname() };
});

setupDomEnvironment();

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
      /@media \(max-width: 991px\)[\s\S]*\.app-header \.app-header__menu-button\.ant-btn\s*\{[^}]*display:\s*inline-flex;/s,
    );
  });

  it('closes the mobile drawer when the viewport switches to desktop', async () => {
    const changeListeners: Array<(event: MediaQueryListEvent) => void> = [];
    const originalMatchMedia = window.matchMedia;
    const matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (type: string, listener: (event: MediaQueryListEvent) => void) => {
        if (query === '(min-width: 992px)' && type === 'change') {
          changeListeners.push(listener);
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
      expect(changeListeners.length).toBeGreaterThan(0);
      act(() => {
        for (const listener of changeListeners) {
          listener({ matches: true } as MediaQueryListEvent);
        }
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
