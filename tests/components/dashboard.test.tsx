// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  fireEvent,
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
import {
  changePeriod,
  dashboard,
  clickPickerDay,
  deferred,
  initialData,
  jsonResponse,
  makeSnapshot,
  marketplaces,
  mockReadableDashboard,
  renderDashboard,
  selectOption,
  visibleSpinCount,
  products,
  sales,
  saleDetails,
  stockData,
} from './test-utils';
import type { DashboardResponse, SaleItem } from '@/lib/types';

vi.mock('next/navigation', async () => {
  const utils = await import('./test-utils');
  return { usePathname: () => utils.getMockPathname() };
});

setupDomEnvironment();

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
