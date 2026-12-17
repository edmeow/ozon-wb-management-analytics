'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, DatePicker, Layout, Space, Spin, Tabs, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { AppHeader } from '@/components/AppHeader';
import { KpiCards } from '@/components/KpiCards';
import { MarketplacesTable } from '@/components/MarketplacesTable';
import { OverviewTab } from '@/components/OverviewTab';
import { ProductsTable } from '@/components/ProductsTable';
import { ReceiptFormModal } from '@/components/ReceiptFormModal';
import { ReceiptsTable } from '@/components/ReceiptsTable';
import { SaleDetailsDrawer } from '@/components/SaleDetailsDrawer';
import { SaleFormModal } from '@/components/SaleFormModal';
import { SalesTable } from '@/components/SalesTable';
import { StockTable } from '@/components/StockTable';
import { apiFetch } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { createSaleDetailsStore } from '@/lib/sale-details-store';
import type {
  InitialDashboardData,
  Period,
  StockResponse,
} from '@/lib/types';

interface DashboardClientProps {
  initialData: InitialDashboardData;
}

type TabKey = 'overview' | 'products' | 'marketplaces' | 'operations' | 'stock';

interface LastRequest {
  from: string | null;
  to: string | null;
  stockDate: string | null;
}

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

interface ResetResponse {
  status: string;
  seeded: Record<string, number>;
  period: Period;
}

export function DashboardClient({ initialData }: DashboardClientProps) {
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
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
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
  const saleDetailsStoreRef = useRef<ReturnType<typeof createSaleDetailsStore> | null>(null);
  if (saleDetailsStoreRef.current === null) {
    saleDetailsStoreRef.current = createSaleDetailsStore();
  }
  const saleDetailsStore = saleDetailsStoreRef.current;

  useEffect(() => {
    setStockDateInput(stockDate ? dayjs(stockDate) : null);
  }, [stockDate]);

  useEffect(() => {
    saleDetailsStore.clear();
  }, [saleDetailsStore, sales, viewStale]);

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

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <AppHeader
        period={period}
        loading={loading}
        resetting={resetting}
        stale={viewStale}
        onPeriodChange={handlePeriodChange}
        onAddReceipt={() => setReceiptOpen(true)}
        onAddSale={() => setSaleOpen(true)}
        onReset={() => void handleReset()}
      />
      <Layout.Content>
        <div className="app-container">
          {error && (
            <Alert
              type="error"
              showIcon
              title="Не удалось загрузить данные"
              description={error}
              action={
                <Button
                  size="small"
                  onClick={handleRetry}
                  disabled={loading || resetting}
                >
                  Повторить
                </Button>
              }
              style={{ marginBottom: 16 }}
            />
          )}
          {viewStale && (
            <Alert
              type="warning"
              showIcon
              title="Данные могли измениться. Обновите показатели, чтобы продолжить."
              action={
                <Button
                  size="small"
                  onClick={handleRetry}
                  disabled={loading || resetting}
                >
                  Повторить
                </Button>
              }
              style={{ marginBottom: 16 }}
            />
          )}
          <KpiCards dashboard={dashboard} />
          <div style={{ marginTop: 16 }}>
            <Tabs
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as TabKey)}
              items={[
                {
                  key: 'overview',
                  label: 'Обзор',
                  children: (
                    <Spin key={loading ? 'loading' : 'idle'} spinning={loading}>
                      <OverviewTab
                        products={products.items}
                        marketplaces={marketplaces.items}
                      />
                    </Spin>
                  ),
                },
                {
                  key: 'products',
                  label: 'Товары',
                  children: (
                    <ProductsTable
                      items={products.items}
                      sales={sales.items}
                      loading={loading}
                      stale={viewStale}
                      resetting={resetting}
                      onOpenSale={handleOpenSaleDetails}
                    />
                  ),
                },
                {
                  key: 'marketplaces',
                  label: 'Маркетплейсы',
                  children: (
                    <MarketplacesTable items={marketplaces.items} loading={loading} />
                  ),
                },
                {
                  key: 'operations',
                  label: 'Операции',
                  children: (
                    <Space orientation="vertical" size="middle" style={{ display: 'flex' }}>
                      <Space wrap>
                        <Button
                          type="primary"
                          onClick={() => setSaleOpen(true)}
                          disabled={loading || resetting || viewStale}
                        >
                          Добавить продажу
                        </Button>
                        <Button
                          type="primary"
                          onClick={() => setReceiptOpen(true)}
                          disabled={loading || resetting || viewStale}
                        >
                          Добавить поступление
                        </Button>
                      </Space>
                      <Tabs
                        items={[
                          {
                            key: 'sales',
                            label: 'Продажи',
                            children: (
                              <SalesTable
                                items={sales.items}
                                loading={loading}
                                stale={viewStale}
                                resetting={resetting}
                                openSaleId={saleDetailsId}
                                detailsStore={saleDetailsStore}
                                onOpenDetails={handleOpenSaleDetails}
                              />
                            ),
                          },
                          {
                            key: 'receipts',
                            label: 'Поступления',
                            children: (
                              <ReceiptsTable items={receipts.items} loading={loading} />
                            ),
                          },
                        ]}
                      />
                    </Space>
                  ),
                },
                {
                  key: 'stock',
                  label: 'Остатки',
                  children: (
                    <Space orientation="vertical" size="middle" style={{ display: 'flex' }}>
                      <Typography.Text strong>
                        {`Остатки на ${formatDate(stock.date)}`}
                      </Typography.Text>
                      <Space wrap>
                        <DatePicker
                          aria-label="Дата остатков"
                          format="DD.MM.YYYY"
                          value={stockDateInput}
                          onChange={(value) => setStockDateInput(value)}
                          allowClear={false}
                          disabled={loading || stockLoading || resetting || viewStale}
                        />
                        <Button
                          type="primary"
                          onClick={() => void handleApplyStockDate()}
                          disabled={
                            !stockDateInput ||
                            loading ||
                            stockLoading ||
                            resetting ||
                            viewStale
                          }
                        >
                          На дату
                        </Button>
                      </Space>
                      {stockError && (
                        <Alert
                          type="error"
                          showIcon
                          title="Не удалось загрузить остатки"
                          description={stockError}
                        />
                      )}
                      <StockTable
                        data={stock}
                        loading={loading || stockLoading}
                        resetting={resetting}
                      />
                    </Space>
                  ),
                },
              ]}
            />
          </div>
        </div>
      </Layout.Content>
      <SaleDetailsDrawer
        saleId={saleDetailsId}
        stale={viewStale}
        resetting={resetting}
        detailsStore={saleDetailsStore}
        onClose={() => setSaleDetailsId(null)}
      />
      <ReceiptFormModal
        open={receiptOpen}
        products={products.items}
        defaultDate={defaultDate}
        onCancel={() => setReceiptOpen(false)}
        onSuccess={handleReceiptSuccess}
      />
      <SaleFormModal
        open={saleOpen}
        products={products.items}
        defaultDate={defaultDate}
        onCancel={() => setSaleOpen(false)}
        onSuccess={handleSaleSuccess}
      />
    </Layout>
  );
}
