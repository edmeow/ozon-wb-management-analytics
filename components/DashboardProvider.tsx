'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { App } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { apiFetch } from '@/lib/client-api';
import {
  createDashboardUiStore,
  DashboardUiStoreContext,
  type DashboardUiStore,
} from '@/lib/dashboard-ui-store';
import { createSaleDetailsStore, type SaleDetailsStore } from '@/lib/sale-details-store';
import type {
  DashboardResponse,
  InitialDashboardData,
  MarketplacesResponse,
  Period,
  ProductsResponse,
  ReceiptsResponse,
  SalesResponse,
  StockResponse,
} from '@/lib/types';

interface LastRequest {
  from: string | null;
  to: string | null;
  stockDate: string | null;
}

interface ResetResponse {
  status: string;
  seeded: Record<string, number>;
  period: Period;
}

export interface DashboardContextValue {
  period: Period;
  dashboard: DashboardResponse;
  products: ProductsResponse;
  marketplaces: MarketplacesResponse;
  receipts: ReceiptsResponse;
  sales: SalesResponse;
  stock: StockResponse;
  stockDate: string | null;
  stockDateInput: Dayjs | null;
  setStockDateInput: Dispatch<SetStateAction<Dayjs | null>>;
  loading: boolean;
  error: string | null;
  viewStale: boolean;
  stockLoading: boolean;
  stockError: string | null;
  resetting: boolean;
  saleDetailsId: number | null;
  setSaleDetailsId: Dispatch<SetStateAction<number | null>>;
  receiptOpen: boolean;
  saleOpen: boolean;
  setReceiptOpen: Dispatch<SetStateAction<boolean>>;
  setSaleOpen: Dispatch<SetStateAction<boolean>>;
  handlePeriodChange: (from: string, to: string) => void;
  handleRetry: () => void;
  handleApplyStockDate: () => Promise<void>;
  handleReset: () => Promise<void>;
  handleOpenSaleDetails: (saleId: number) => void;
  handleReceiptSuccess: () => void;
  handleSaleSuccess: () => void;
  saleDetailsStore: SaleDetailsStore;
  defaultDate: string;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

function buildStockQuery(date: string | null): string {
  return date ? `?date=${encodeURIComponent(date)}` : '';
}

function buildSnapshotQuery(
  from?: string | null,
  to?: string | null,
  date?: string | null,
): string {
  const params = new URLSearchParams();
  if (from && to) {
    params.set('from', from);
    params.set('to', to);
  }
  if (date) params.set('date', date);
  const query = params.toString();
  return query ? `?${query}` : '';
}

interface DashboardProviderProps {
  initialData: InitialDashboardData;
  children: ReactNode;
}

export function DashboardProvider({ initialData, children }: DashboardProviderProps) {
  const { message } = App.useApp();
  const initialStockDate = initialData.stock.date ?? initialData.dashboard.period.to;
  const [dashboard, setDashboard] = useState(initialData.dashboard);
  const [products, setProducts] = useState(initialData.products);
  const [marketplaces, setMarketplaces] = useState(initialData.marketplaces);
  const [receipts, setReceipts] = useState(initialData.receipts);
  const [sales, setSales] = useState(initialData.sales);
  const [stock, setStock] = useState(initialData.stock);
  const [stockDate, setStockDate] = useState<string | null>(initialStockDate);
  const [stockDateInput, setStockDateInput] = useState<Dayjs | null>(() =>
    initialStockDate ? dayjs(initialStockDate) : null,
  );
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [saleDetailsId, setSaleDetailsId] = useState<number | null>(null);
  const [period, setPeriod] = useState<Period>(initialData.dashboard.period);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewStale, setViewStale] = useState(false);
  const lastRequest = useRef<LastRequest>({
    from: initialData.dashboard.period.from,
    to: initialData.dashboard.period.to,
    stockDate: initialStockDate,
  });
  const refreshSeqRef = useRef(0);
  const stockSeqRef = useRef(0);
  const periodRef = useRef<Period>(initialData.dashboard.period);
  const stockDateRef = useRef<string | null>(initialStockDate);
  const saleDetailsStoreRef = useRef<SaleDetailsStore | null>(null);
  if (saleDetailsStoreRef.current === null) {
    saleDetailsStoreRef.current = createSaleDetailsStore();
  }
  const saleDetailsStore = saleDetailsStoreRef.current;
  const uiStoreRef = useRef<DashboardUiStore | null>(null);
  if (uiStoreRef.current === null) {
    uiStoreRef.current = createDashboardUiStore();
  }
  const uiStore = uiStoreRef.current;

  useEffect(() => {
    setStockDateInput(stockDate ? dayjs(stockDate) : null);
  }, [stockDate]);

  useEffect(() => {
    saleDetailsStore.clear();
    uiStore.resetSalesTableView();
  }, [saleDetailsStore, uiStore, sales, viewStale]);

  const refreshAll = async (
    from?: string | null,
    to?: string | null,
    stockDateArg?: string | null,
  ) => {
    const nextStockDate = stockDateArg ?? to ?? null;
    const refreshSeq = ++refreshSeqRef.current;
    // Any pending standalone stock lookup belongs to an older view of the data.
    stockSeqRef.current += 1;
    setStockLoading(false);
    lastRequest.current = { from: from ?? null, to: to ?? null, stockDate: nextStockDate };
    setLoading(true);
    setError(null);
    setStockError(null);

    const isCurrent = () => refreshSeqRef.current === refreshSeq;

    try {
      const snapshot = await apiFetch<InitialDashboardData>(
        `/api/snapshot${buildSnapshotQuery(from, to, nextStockDate)}`,
      );
      if (!isCurrent()) return;
      const appliedStockDate = snapshot.stock.date ?? nextStockDate;
      periodRef.current = snapshot.dashboard.period;
      stockDateRef.current = appliedStockDate;
      setDashboard(snapshot.dashboard);
      setProducts(snapshot.products);
      setMarketplaces(snapshot.marketplaces);
      setReceipts(snapshot.receipts);
      setSales(snapshot.sales);
      setStock(snapshot.stock);
      setPeriod(snapshot.dashboard.period);
      setStockDate(appliedStockDate);
      // Reset the picker explicitly even when the applied date is unchanged.
      setStockDateInput(appliedStockDate ? dayjs(appliedStockDate) : null);
      setViewStale(false);
      setError(null);
      setStockError(null);
    } catch (err) {
      if (!isCurrent()) return;
      setError(err instanceof Error ? err.message : 'Не удалось выполнить запрос');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  };

  const handlePeriodChange = (from: string, to: string) => {
    void refreshAll(from, to, to);
  };

  const handleRetry = () => {
    void refreshAll(
      lastRequest.current.from,
      lastRequest.current.to,
      lastRequest.current.stockDate,
    );
  };

  const defaultDate = period.to ?? dayjs().format('YYYY-MM-DD');

  const handleOpenSaleDetails = (saleId: number) => {
    if (viewStale || resetting) return;
    setSaleDetailsId(saleId);
  };

  const handleReceiptSuccess = () => {
    setViewStale(true);
    setSaleDetailsId(null);
    setReceiptOpen(false);
    void refreshAll(periodRef.current.from, periodRef.current.to, stockDateRef.current);
  };

  const handleSaleSuccess = () => {
    setViewStale(true);
    setSaleDetailsId(null);
    setSaleOpen(false);
    void refreshAll(periodRef.current.from, periodRef.current.to, stockDateRef.current);
  };

  const handleReset = async () => {
    setResetting(true);
    setSaleDetailsId(null);
    // Invalidate every outstanding read before the reset request starts.
    refreshSeqRef.current += 1;
    stockSeqRef.current += 1;
    setLoading(false);
    setStockLoading(false);
    setStockError(null);
    try {
      const response = await apiFetch<ResetResponse>('/api/reset', { method: 'POST' });
      message.success('Демо-данные восстановлены');
      setViewStale(true);
      setReceiptOpen(false);
      setSaleOpen(false);
      setSaleDetailsId(null);
      // Keep `resetting` true while the snapshot starts so the header spinner
      // remains conditionally rendered until `loading` takes over with no gap.
      await refreshAll(response.period.from, response.period.to, response.period.to);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Не удалось выполнить запрос');
    } finally {
      setResetting(false);
    }
  };

  const handleApplyStockDate = async () => {
    if (!stockDateInput || viewStale) return;
    const date = stockDateInput.format('YYYY-MM-DD');
    const refreshSeq = refreshSeqRef.current;
    const stockSeq = ++stockSeqRef.current;
    const isCurrent = () =>
      stockSeqRef.current === stockSeq && refreshSeqRef.current === refreshSeq;
    setStockLoading(true);
    setStockError(null);
    try {
      const nextStock = await apiFetch<StockResponse>(`/api/stock${buildStockQuery(date)}`);
      if (!isCurrent()) return;
      const appliedStockDate = nextStock.date ?? date;
      stockDateRef.current = appliedStockDate;
      setStock(nextStock);
      setStockDate(appliedStockDate);
      setStockDateInput(dayjs(appliedStockDate));
    } catch (err) {
      if (!isCurrent()) return;
      setStockError(err instanceof Error ? err.message : 'Не удалось выполнить запрос');
    } finally {
      if (isCurrent()) setStockLoading(false);
    }
  };

  const value: DashboardContextValue = {
    period,
    dashboard,
    products,
    marketplaces,
    receipts,
    sales,
    stock,
    stockDate,
    stockDateInput,
    setStockDateInput,
    loading,
    error,
    viewStale,
    stockLoading,
    stockError,
    resetting,
    saleDetailsId,
    setSaleDetailsId,
    receiptOpen,
    saleOpen,
    setReceiptOpen,
    setSaleOpen,
    handlePeriodChange,
    handleRetry,
    handleApplyStockDate,
    handleReset,
    handleOpenSaleDetails,
    handleReceiptSuccess,
    handleSaleSuccess,
    saleDetailsStore,
    defaultDate,
  };

  return (
    <DashboardContext.Provider value={value}>
      <DashboardUiStoreContext.Provider value={uiStore}>
        {children}
      </DashboardUiStoreContext.Provider>
    </DashboardContext.Provider>
  );
}

export function useDashboard(): DashboardContextValue {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error('useDashboard must be used within DashboardProvider');
  }
  return context;
}
