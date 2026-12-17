// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { KpiCards } from '@/components/KpiCards';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type { DashboardResponse } from '@/lib/types';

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
});

afterEach(() => {
  cleanup();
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
});
