// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReceiptFormModal } from '@/components/ReceiptFormModal';
import { SaleFormModal } from '@/components/SaleFormModal';
import { products, setupDomEnvironment } from './test-utils';

setupDomEnvironment();

async function hydrateClosedModal(element: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.innerHTML = renderToString(element);
  const recoverableErrors: unknown[] = [];
  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => {
    root = hydrateRoot(container, element, {
      onRecoverableError: (error) => recoverableErrors.push(error),
    });
  });
  await act(async () => {
    root?.unmount();
  });
  container.remove();
  return recoverableErrors;
}

describe('closed form modals SSR hydration', () => {
  it('hydrates ReceiptFormModal without recoverable hydration errors', async () => {
    const element = (
      <ConfigProvider>
        <App>
          <ReceiptFormModal
            open={false}
            products={products}
            defaultDate="2025-12-07"
            onCancel={() => {}}
            onSuccess={() => {}}
          />
        </App>
      </ConfigProvider>
    );

    const errors = await hydrateClosedModal(element);

    expect(errors).toEqual([]);
  });

  it('hydrates SaleFormModal without recoverable hydration errors', async () => {
    const element = (
      <ConfigProvider>
        <App>
          <SaleFormModal
            open={false}
            products={products}
            defaultDate="2025-12-07"
            onCancel={() => {}}
            onSuccess={() => {}}
          />
        </App>
      </ConfigProvider>
    );

    const errors = await hydrateClosedModal(element);

    expect(errors).toEqual([]);
  });
});
