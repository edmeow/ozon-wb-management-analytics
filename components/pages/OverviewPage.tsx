'use client';

import { Spin } from 'antd';
import { useDashboard } from '@/components/DashboardProvider';
import { KpiCards } from '@/components/KpiCards';
import { OverviewTab } from '@/components/OverviewTab';

export function OverviewPage() {
  const { dashboard, products, marketplaces, loading } = useDashboard();

  return (
    <>
      <KpiCards dashboard={dashboard} />
      <div style={{ marginTop: 16 }}>
        <Spin key={loading ? 'loading' : 'idle'} spinning={loading}>
          <OverviewTab products={products.items} marketplaces={marketplaces.items} />
        </Spin>
      </div>
    </>
  );
}
