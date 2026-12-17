'use client';

import type { CSSProperties } from 'react';
import { Card, Col, Row, Statistic, Tooltip } from 'antd';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type { DashboardResponse } from '@/lib/types';

interface KpiCardsProps {
  dashboard: DashboardResponse;
}

const captionStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 400,
  color: '#8c8c8c',
};

export function KpiCards({ dashboard }: KpiCardsProps) {
  const profitColor = dashboard.profit_kop >= 0 ? '#3f8600' : '#cf1322';
  const stockCaption = dashboard.stock.as_of
    ? `на ${formatDate(dashboard.stock.as_of)}`
    : '—';

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} sm={12} md={8} xl={4}>
        <Card>
          <Statistic title="Выручка" value={formatRub(dashboard.revenue_kop)} />
        </Card>
      </Col>
      <Col xs={24} sm={12} md={8} xl={4}>
        <Card>
          <Statistic
            title={
              <span>
                Расходы
                <div style={captionStyle}>за период</div>
              </span>
            }
            value={formatRub(dashboard.expenses_kop)}
          />
        </Card>
      </Col>
      <Col xs={24} sm={12} md={8} xl={4}>
        <Card>
          <Statistic title="Себестоимость" value={formatRub(dashboard.cost_kop)} />
        </Card>
      </Col>
      <Col xs={24} sm={12} md={8} xl={4}>
        <Card>
          <Statistic
            title="Прибыль"
            value={formatRub(dashboard.profit_kop)}
            styles={{ content: { color: profitColor } }}
          />
        </Card>
      </Col>
      <Col xs={24} sm={12} md={8} xl={4}>
        <Card>
          <Statistic
            title={
              <Tooltip title="Прибыль / выручка за период; «—» при нулевой выручке">
                <span>Маржинальность</span>
              </Tooltip>
            }
            value={formatPercent(dashboard.margin_pct)}
          />
        </Card>
      </Col>
      <Col xs={24} sm={12} md={8} xl={4}>
        <Card>
          <Statistic
            title={
              <span>
                Стоимость остатков
                <div style={captionStyle}>{stockCaption}</div>
              </span>
            }
            value={formatRub(dashboard.stock.value_kop)}
          />
        </Card>
      </Col>
    </Row>
  );
}
