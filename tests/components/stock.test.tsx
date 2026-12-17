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
import { StockTable } from '@/components/StockTable';
import {
  clickPickerDay,
  changePeriod,
  deferred,
  initialData,
  jsonResponse,
  mockDashboardFetch,
  mockReadableDashboard,
  renderDashboard,
  stockData,
} from './test-utils';
import type { StockResponse } from '@/lib/types';

vi.mock('next/navigation', async () => {
  const utils = await import('./test-utils');
  return { usePathname: () => utils.getMockPathname() };
});

setupDomEnvironment();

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
