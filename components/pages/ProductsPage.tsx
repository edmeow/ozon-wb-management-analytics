'use client';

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
    <ProductsTable
      items={products.items}
      sales={sales.items}
      loading={loading}
      stale={viewStale}
      resetting={resetting}
      onOpenSale={handleOpenSaleDetails}
    />
  );
}
