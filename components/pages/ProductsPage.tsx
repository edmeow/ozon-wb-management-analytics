'use client';

import { Card } from 'antd';
import { useDashboard } from '@/components/DashboardProvider';
import { ProductsTable } from '@/components/ProductsTable';

export function ProductsPage() {
  const {
    products,
    sales,
    loading,
    viewStale,
    resetting,
    handleOpenSaleDetails,
  } = useDashboard();

  return (
    <section className="expim-page">
      <header className="expim-page-header">
        <span className="expim-eyebrow">Каталог</span>
        <h2 className="expim-page-title">Товары</h2>
        <p className="expim-page-description">
          Выручка, себестоимость, прибыль и остатки по каждому SKU за выбранный
          период. Нажмите на товар, чтобы открыть его продажи.
        </p>
      </header>
      <Card className="expim-table-card" styles={{ body: { padding: 0 } }}>
        <ProductsTable
          items={products.items}
          sales={sales.items}
          loading={loading}
          stale={viewStale}
          resetting={resetting}
          onOpenSale={handleOpenSaleDetails}
        />
      </Card>
    </section>
  );
}
