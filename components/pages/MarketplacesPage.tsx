'use client';

import { Card } from 'antd';
import { useDashboard } from '@/components/DashboardProvider';
import { MarketplacesTable } from '@/components/MarketplacesTable';

export function MarketplacesPage() {
  const { marketplaces, loading } = useDashboard();

  return (
    <section className="expim-page">
      <header className="expim-page-header">
        <span className="expim-eyebrow">Площадки</span>
        <h2 className="expim-page-title">Маркетплейсы</h2>
        <p className="expim-page-description">
          Сравнение Ozon и Wildberries по выручке, расходам, прибыли и
          маржинальности за выбранный период.
        </p>
      </header>
      <Card className="expim-table-card" styles={{ body: { padding: 0 } }}>
        <MarketplacesTable items={marketplaces.items} loading={loading} />
      </Card>
    </section>
  );
}
