'use client';

import { useDashboard } from '@/components/DashboardProvider';
import { MarketplacesTable } from '@/components/MarketplacesTable';

export function MarketplacesPage() {
  const { marketplaces, loading } = useDashboard();

  return <MarketplacesTable items={marketplaces.items} loading={loading} />;
}
