'use client';

import { Spin } from 'antd';
import Link from 'next/link';
import { useDashboard } from '@/components/DashboardProvider';
import { KpiCards } from '@/components/KpiCards';
import { OverviewTab } from '@/components/OverviewTab';
import { formatDate, formatRub } from '@/lib/format';

const QUICK_LINK_META = [
  {
    href: '/products',
    label: 'Товары',
    description: 'Выручка, маржинальность и остатки по SKU.',
  },
  {
    href: '/marketplaces',
    label: 'Маркетплейсы',
    description: 'Сравнение Ozon и Wildberries по выручке и прибыли.',
  },
  {
    href: '/operations',
    label: 'Операции',
    description: 'Продажи и поступления с FIFO-детализацией.',
  },
  {
    href: '/stock',
    label: 'Остатки',
    description: 'Остатки и стоимость партий на выбранную дату.',
  },
] as const;

export function OverviewPage() {
  const {
    dashboard,
    products,
    marketplaces,
    sales,
    receipts,
    stock,
    loading,
  } = useDashboard();

  const quickMetrics: Record<(typeof QUICK_LINK_META)[number]['href'], string> = {
    '/products': `${products.items.length} позиций в отчёте`,
    '/marketplaces': `${marketplaces.items.length} площадки · ${formatRub(dashboard.revenue_kop)}`,
    '/operations': `${sales.items.length} продаж · ${receipts.items.length} поступлений`,
    '/stock': `${formatDate(stock.date)} · ${formatRub(stock.totals.value_kop)}`,
  };

  return (
    <div className="overview-page">
      <section className="overview-section" aria-labelledby="overview-kpi-title">
        <div className="expim-section-heading">
          <div>
            <h2 id="overview-kpi-title" className="expim-section-title">
              Ключевые показатели
            </h2>
          </div>
        </div>
        <KpiCards dashboard={dashboard} />
      </section>

      <section
        className="overview-quick-links"
        aria-label="Быстрый переход к разделам"
      >
        {QUICK_LINK_META.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="overview-quick-card"
          >
            <strong className="overview-quick-card__title">{item.label}</strong>
            <span className="overview-quick-card__description">
              {item.description}
            </span>
            <span className="overview-quick-card__metric">
              {quickMetrics[item.href]}
            </span>
          </Link>
        ))}
      </section>

      <section className="overview-section overview-charts">
        <Spin key={loading ? 'loading' : 'idle'} spinning={loading}>
          <OverviewTab products={products.items} marketplaces={marketplaces.items} />
        </Spin>
      </section>
    </div>
  );
}
