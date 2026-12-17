'use client';

import { useRef, useState } from 'react';
import { Alert, Button, Layout, Spin, Tabs } from 'antd';
import { AppHeader } from '@/components/AppHeader';
import { KpiCards } from '@/components/KpiCards';
import { MarketplacesTable } from '@/components/MarketplacesTable';
import { OverviewTab } from '@/components/OverviewTab';
import { ProductsTable } from '@/components/ProductsTable';
import { apiFetch } from '@/lib/client-api';
import type {
  DashboardResponse,
  MarketplacesResponse,
  Period,
  ProductsResponse,
  ReceiptsResponse,
  SalesResponse,
  StockResponse,
} from '@/lib/types';

export interface InitialDashboardData {
  dashboard: DashboardResponse;
  products: ProductsResponse;
  marketplaces: MarketplacesResponse;
  receipts: ReceiptsResponse;
  sales: SalesResponse;
  stock: StockResponse;
}

interface DashboardClientProps {
  initialData: InitialDashboardData;
}

type TabKey = 'overview' | 'products' | 'marketplaces';

function buildQuery(from?: string | null, to?: string | null): string {
  if (!from || !to) return '';
  const params = new URLSearchParams();
  params.set('from', from);
  params.set('to', to);
  return `?${params.toString()}`;
}

export function DashboardClient({ initialData }: DashboardClientProps) {
  const [dashboard, setDashboard] = useState<DashboardResponse>(initialData.dashboard);
  const [products, setProducts] = useState<ProductsResponse>(initialData.products);
  const [marketplaces, setMarketplaces] = useState<MarketplacesResponse>(initialData.marketplaces);
  const [period, setPeriod] = useState<Period>(initialData.dashboard.period);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastRequest = useRef<{ from: string | null; to: string | null }>({
    from: initialData.dashboard.period.from,
    to: initialData.dashboard.period.to,
  });

  const refreshReadModels = async (from?: string | null, to?: string | null) => {
    lastRequest.current = { from: from ?? null, to: to ?? null };
    setLoading(true);
    setError(null);

    try {
      const query = buildQuery(from, to);
      const [nextDashboard, nextProducts, nextMarketplaces] = await Promise.all([
        apiFetch<DashboardResponse>(`/api/dashboard${query}`),
        apiFetch<ProductsResponse>(`/api/products${query}`),
        apiFetch<MarketplacesResponse>(`/api/marketplaces${query}`),
      ]);
      setDashboard(nextDashboard);
      setProducts(nextProducts);
      setMarketplaces(nextMarketplaces);
      setPeriod(nextDashboard.period);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить запрос');
    } finally {
      setLoading(false);
    }
  };

  const handlePeriodChange = (from: string, to: string) => {
    void refreshReadModels(from, to);
  };

  const handleRetry = () => {
    void refreshReadModels(lastRequest.current.from, lastRequest.current.to);
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <AppHeader period={period} loading={loading} onPeriodChange={handlePeriodChange} />
      <Layout.Content>
        <div className="app-container">
          {error && (
            <Alert
              type="error"
              showIcon
              title="Не удалось загрузить данные"
              description={error}
              action={
                <Button size="small" onClick={handleRetry} loading={loading}>
                  Повторить
                </Button>
              }
              style={{ marginBottom: 16 }}
            />
          )}
          <KpiCards dashboard={dashboard} />
          <div style={{ marginTop: 16 }}>
            <Spin spinning={loading}>
              <Tabs
                activeKey={activeTab}
                onChange={(key) => setActiveTab(key as TabKey)}
                items={[
                  {
                    key: 'overview',
                    label: 'Обзор',
                    children: (
                      <OverviewTab
                        products={products.items}
                        marketplaces={marketplaces.items}
                      />
                    ),
                  },
                  {
                    key: 'products',
                    label: 'Товары',
                    children: <ProductsTable items={products.items} loading={loading} />,
                  },
                  {
                    key: 'marketplaces',
                    label: 'Маркетплейсы',
                    children: (
                      <MarketplacesTable items={marketplaces.items} loading={loading} />
                    ),
                  },
                ]}
              />
            </Spin>
          </div>
        </div>
      </Layout.Content>
    </Layout>
  );
}
