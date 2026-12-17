'use client';

import type { ReactNode } from 'react';
import { Card, Col, Row, Tooltip } from 'antd';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type { DashboardResponse } from '@/lib/types';

interface KpiCardsProps {
  dashboard: DashboardResponse;
}

type KpiTone = 'primary' | 'positive' | 'negative' | 'neutral' | 'stock';

interface KpiCardItem {
  key: string;
  label: string;
  value: string;
  caption?: ReactNode;
  tone: KpiTone;
  icon: ReactNode;
  title?: ReactNode;
}

function KpiIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const icons = {
  revenue: (
    <KpiIcon>
      <path d="M4 19V5M4 19h16" />
      <path d="m7 15 4-4 3 3 5-6" />
    </KpiIcon>
  ),
  expenses: (
    <KpiIcon>
      <path d="M4 6h16v12H4z" />
      <path d="M4 10h16M8 15h3" />
    </KpiIcon>
  ),
  cost: (
    <KpiIcon>
      <path d="M12 3 3 8.5v7L12 21l9-5.5v-7L12 3Z" />
      <path d="m3 8.5 9 5.5 9-5.5M12 14v7" />
    </KpiIcon>
  ),
  profit: (
    <KpiIcon>
      <path d="M5 15 10 10l3 3 6-7" />
      <path d="M15 6h4v4" />
    </KpiIcon>
  ),
  margin: (
    <KpiIcon>
      <path d="M6 18 18 6" />
      <circle cx="7.5" cy="7.5" r="2" />
      <circle cx="16.5" cy="16.5" r="2" />
    </KpiIcon>
  ),
  stock: (
    <KpiIcon>
      <path d="M3 9.5 12 4l9 5.5V20H3V9.5Z" />
      <path d="M7 20v-6h10v6M7 10h10" />
    </KpiIcon>
  ),
};

function ProfitCaption({ profitKop }: { profitKop: number }) {
  if (profitKop > 0) return 'прибыль за период';
  if (profitKop < 0) return 'убыток за период';
  return 'нулевой результат';
}

export function KpiCards({ dashboard }: KpiCardsProps) {
  const stockCaption = dashboard.stock.as_of
    ? `на ${formatDate(dashboard.stock.as_of)}`
    : '—';
  const profitTone: KpiTone = dashboard.profit_kop >= 0 ? 'positive' : 'negative';
  const marginTone: KpiTone =
    dashboard.margin_pct === null
      ? 'neutral'
      : dashboard.margin_pct >= 0
        ? 'positive'
        : 'negative';

  const marginLabel = (
    <Tooltip title="Прибыль / выручка за период; «—» при нулевой выручке">
      <span>Маржинальность</span>
    </Tooltip>
  );

  const items: KpiCardItem[] = [
    {
      key: 'revenue',
      label: 'Выручка',
      value: formatRub(dashboard.revenue_kop),
      caption: 'по продажам за период',
      tone: 'primary',
      icon: icons.revenue,
    },
    {
      key: 'expenses',
      label: 'Расходы',
      value: formatRub(dashboard.expenses_kop),
      caption: 'за период',
      tone: 'neutral',
      icon: icons.expenses,
    },
    {
      key: 'cost',
      label: 'Себестоимость',
      value: formatRub(dashboard.cost_kop),
      caption: 'списание по FIFO',
      tone: 'neutral',
      icon: icons.cost,
    },
    {
      key: 'profit',
      label: 'Прибыль',
      value: formatRub(dashboard.profit_kop),
      caption: <ProfitCaption profitKop={dashboard.profit_kop} />,
      tone: profitTone,
      icon: icons.profit,
    },
    {
      key: 'margin',
      label: 'Маржинальность',
      title: marginLabel,
      value: formatPercent(dashboard.margin_pct),
      caption:
        dashboard.margin_pct === null
          ? 'нет данных при нулевой выручке'
          : 'доля прибыли в выручке',
      tone: marginTone,
      icon: icons.margin,
    },
    {
      key: 'stock',
      label: 'Стоимость остатков',
      value: formatRub(dashboard.stock.value_kop),
      caption: stockCaption,
      tone: 'stock',
      icon: icons.stock,
    },
  ];

  return (
    <Row gutter={[16, 16]} className="expim-kpi-grid">
      {items.map((item) => (
        <Col
          key={item.key}
          xs={24}
          md={12}
          xl={8}
          className="expim-kpi-col"
        >
          <Card
            className={`expim-kpi-card expim-kpi-card--${item.tone}`}
            styles={{ body: { padding: 0 } }}
          >
            <div className="expim-kpi-card__inner">
              <div className="expim-kpi-card__top">
                <span className="expim-kpi-card__label">
                  {item.title ?? item.label}
                </span>
                <span className="expim-kpi-card__icon" aria-hidden="true">
                  {item.icon}
                </span>
              </div>
              <div className="expim-kpi-card__value">{item.value}</div>
              {item.caption && (
                <div className="expim-kpi-card__caption">{item.caption}</div>
              )}
            </div>
          </Card>
        </Col>
      ))}
    </Row>
  );
}
