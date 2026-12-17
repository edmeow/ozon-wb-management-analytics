// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  fireEvent,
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
import { ProductsTable } from '@/components/ProductsTable';
import { products, sales } from './test-utils';

vi.mock('next/navigation', async () => {
  const utils = await import('./test-utils');
  return { usePathname: () => utils.getMockPathname() };
});

setupDomEnvironment();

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
