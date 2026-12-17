// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setupDomEnvironment } from './test-utils';
import { SaleDetailsDrawer } from '@/components/SaleDetailsDrawer';
import { SalesTable } from '@/components/SalesTable';
import {
  deferred,
  jsonResponse,
  saleDetails,
  sales,
} from './test-utils';
import type { SaleDetailsResponse } from '@/lib/types';

vi.mock('next/navigation', async () => {
  const utils = await import('./test-utils');
  return { usePathname: () => utils.getMockPathname() };
});

setupDomEnvironment();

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

