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
import type { ProductReportItem } from '@/lib/types';
import { App, ConfigProvider } from 'antd';
import { ReceiptFormModal } from '@/components/ReceiptFormModal';
import { SaleFormModal } from '@/components/SaleFormModal';
import {
  deferred,
  expectFieldError,
  jsonResponse,
  products,
  QUANTITY_ERROR,
  renderReceiptModal,
  renderSaleModal,
  selectOption,
} from './test-utils';

vi.mock('next/navigation', async () => {
  const utils = await import('./test-utils');
  return { usePathname: () => utils.getMockPathname() };
});

setupDomEnvironment();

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
