'use client';

import { Card, Col, Empty, Row } from 'antd';
import { formatRub } from '@/lib/format';
import type { MarketplaceReportItem, ProductReportItem } from '@/lib/types';

interface OverviewTabProps {
  products: ProductReportItem[];
  marketplaces: MarketplaceReportItem[];
}

const REVENUE_COLOR = '#F15A24';
const PROFIT_COLOR = '#1E9E62';
const LOSS_COLOR = '#D14343';
const PROFIT_TEXT_COLOR = '#157A4A';
const LOSS_TEXT_COLOR = '#B42318';
const MARKETPLACE_COLORS: Record<MarketplaceReportItem['marketplace'], string> = {
  ozon: '#005BFF',
  wb: '#FA47D8',
};
const AXIS_COLOR = '#E8E3DC';
const GRID_COLOR = '#F0ECE6';
const LABEL_COLOR = '#736D65';
const VALUE_COLOR = '#1F1D1A';

function truncate(text: string, max = 14): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function ProductsChart({ products }: { products: ProductReportItem[] }) {
  const width = 520;
  const height = 260;
  const padding = { left: 16, right: 16, top: 20, bottom: 44 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const maxPos = Math.max(
    1,
    ...products.map((p) => p.revenue_kop),
    ...products.map((p) => (p.profit_kop > 0 ? p.profit_kop : 0)),
  );
  const maxNeg = Math.max(0, ...products.map((p) => (p.profit_kop < 0 ? -p.profit_kop : 0)));
  const totalRange = maxPos + maxNeg;
  const zeroY = padding.top + (maxPos / totalRange) * chartHeight;
  const scale = chartHeight / totalRange;

  const groupWidth = products.length > 0 ? chartWidth / products.length : chartWidth;
  const barWidth = Math.min(28, groupWidth / 3.2);

  return (
    <svg
      role="img"
      aria-label="Выручка и прибыль по товарам"
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
    >
      <line
        x1={padding.left}
        x2={width - padding.right}
        y1={zeroY}
        y2={zeroY}
        stroke={AXIS_COLOR}
        strokeWidth={1}
      />
      {[0.5, 1].map((frac) => (
        <line
          key={frac}
          x1={padding.left}
          x2={width - padding.right}
          y1={zeroY - maxPos * frac * scale}
          y2={zeroY - maxPos * frac * scale}
          stroke={GRID_COLOR}
          strokeWidth={1}
        />
      ))}
      {products.map((product, index) => {
        const centerX = padding.left + groupWidth * index + groupWidth / 2;
        const revenueX = centerX - barWidth - 2;
        const profitX = centerX + 2;
        const revenueHeight = product.revenue_kop * scale;
        const profitHeight = Math.abs(product.profit_kop) * scale;
        const profitY =
          product.profit_kop >= 0 ? zeroY - profitHeight : zeroY;
        const profitColor = product.profit_kop >= 0 ? PROFIT_COLOR : LOSS_COLOR;

        return (
          <g key={product.product_id}>
            <rect
              x={revenueX}
              y={zeroY - revenueHeight}
              width={barWidth}
              height={revenueHeight}
              fill={REVENUE_COLOR}
              rx={2}
            >
              <title>{`${product.name}: выручка ${formatRub(product.revenue_kop)}`}</title>
            </rect>
            <rect
              x={profitX}
              y={profitY}
              width={barWidth}
              height={profitHeight}
              fill={profitColor}
              rx={2}
            >
              <title>{`${product.name}: прибыль ${formatRub(product.profit_kop)}`}</title>
            </rect>
            <text
              x={centerX}
              y={height - padding.bottom + 18}
              textAnchor="middle"
              fontSize={12}
              fill={LABEL_COLOR}
            >
              {truncate(product.name)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function MarketplacesChart({ marketplaces }: { marketplaces: MarketplaceReportItem[] }) {
  const totalRevenue = marketplaces.reduce((sum, item) => sum + item.revenue_kop, 0);
  const radius = 54;
  const strokeWidth = 26;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const hasRevenue = totalRevenue > 0;

  return (
    <div className="expim-marketplaces-chart">
      {hasRevenue ? (
        <svg
          role="img"
          aria-label="Доля выручки по маркетплейсам"
          viewBox="0 0 160 160"
          style={{ width: 160, height: 160, flex: '0 0 auto' }}
        >
          <g transform="rotate(-90 80 80)">
            <circle cx={80} cy={80} r={radius} fill="none" stroke={GRID_COLOR} strokeWidth={strokeWidth} />
            {marketplaces.map((item) => {
              const fraction = item.revenue_kop / totalRevenue;
              const length = fraction * circumference;
              const dashOffset = -offset;
              offset += length;
              return (
                <circle
                  key={item.marketplace}
                  cx={80}
                  cy={80}
                  r={radius}
                  fill="none"
                  stroke={MARKETPLACE_COLORS[item.marketplace]}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={dashOffset}
                >
                  <title>{`${item.marketplace === 'ozon' ? 'Ozon' : 'Wildberries'}: ${formatRub(item.revenue_kop)}`}</title>
                </circle>
              );
            })}
          </g>
          <text x={80} y={76} textAnchor="middle" fontSize={11} fill={LABEL_COLOR}>
            Выручка
          </text>
          <text x={80} y={94} textAnchor="middle" fontSize={12} fill={VALUE_COLOR}>
            {formatRub(totalRevenue)}
          </text>
        </svg>
      ) : (
        <div role="status" className="expim-chart-unavailable">
          Доля выручки недоступна: выручка за период равна 0
        </div>
      )}
      <div className="expim-marketplaces-legend">
        <div className="expim-chart-subtitle">Доля выручки</div>
        {marketplaces.map((item) => {
          const share = hasRevenue ? (item.revenue_kop / totalRevenue) * 100 : null;
          const label = item.marketplace === 'ozon' ? 'Ozon' : 'Wildberries';
          const color = MARKETPLACE_COLORS[item.marketplace];
          const profitColor = item.profit_kop >= 0 ? PROFIT_TEXT_COLOR : LOSS_TEXT_COLOR;
          return (
            <div key={item.marketplace} className="expim-marketplaces-legend__row">
              <span className="expim-marketplaces-legend__name">
                <span
                  className="expim-marketplaces-legend__swatch"
                  style={{ background: color }}
                />
                <span>{label}</span>
              </span>
              <span className="expim-marketplaces-legend__values">
                <div>
                  {share === null
                    ? formatRub(item.revenue_kop)
                    : `${formatRub(item.revenue_kop)} · ${share.toFixed(1).replace('.', ',')}%`}
                </div>
                <div style={{ fontSize: 12, color: profitColor }}>
                  {`Прибыль: ${formatRub(item.profit_kop)}`}
                </div>
              </span>
            </div>
          );
        })}
      </div>
      <div className="expim-marketplaces-profit">
        <div className="expim-chart-subtitle">Прибыль по площадкам</div>
        <MarketplaceProfitChart marketplaces={marketplaces} />
      </div>
    </div>
  );
}

function MarketplaceLabel(marketplace: MarketplaceReportItem['marketplace']): string {
  return marketplace === 'ozon' ? 'Ozon' : 'Wildberries';
}

function MarketplaceProfitChart({ marketplaces }: { marketplaces: MarketplaceReportItem[] }) {
  const width = 440;
  const labelWidth = 92;
  const barAreaWidth = 236;
  const valueX = 344;
  const rowHeight = 34;
  const barHeight = 18;
  const paddingTop = 10;
  const paddingBottom = 10;
  const height = paddingTop + paddingBottom + marketplaces.length * rowHeight;

  const maxPos = Math.max(
    0,
    ...marketplaces.map((item) => (item.profit_kop > 0 ? item.profit_kop : 0)),
  );
  const maxNeg = Math.max(
    0,
    ...marketplaces.map((item) => (item.profit_kop < 0 ? -item.profit_kop : 0)),
  );
  const totalRange = maxPos + maxNeg;
  // Reserve left space for negative bars (maxNeg) and right space for positive
  // bars (maxPos): leftmost bar starts at labelWidth, rightmost ends at
  // labelWidth + barAreaWidth, so value labels at valueX never overlap bars.
  const zeroX = labelWidth + (totalRange > 0 ? (maxNeg / totalRange) * barAreaWidth : 0);
  const scale = totalRange > 0 ? barAreaWidth / totalRange : 0;

  return (
    <svg
      role="img"
      aria-label="Прибыль по маркетплейсам"
      data-testid="marketplace-profit-chart"
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
    >
      <line
        x1={zeroX}
        x2={zeroX}
        y1={paddingTop}
        y2={height - paddingBottom}
        stroke={AXIS_COLOR}
        strokeWidth={1}
      />
      {marketplaces.map((item, index) => {
        const rowY = paddingTop + index * rowHeight;
        const barY = rowY + (rowHeight - barHeight) / 2;
        const isPositive = item.profit_kop >= 0;
        const barLength = Math.abs(item.profit_kop) * scale;
        const barX = isPositive ? zeroX : zeroX - barLength;
        const fill = isPositive ? PROFIT_COLOR : LOSS_COLOR;
        const textFill = isPositive ? PROFIT_TEXT_COLOR : LOSS_TEXT_COLOR;
        const label = MarketplaceLabel(item.marketplace);

        return (
          <g key={item.marketplace}>
            <text
              x={0}
              y={rowY + rowHeight / 2 + 4}
              fontSize={12}
              fill={LABEL_COLOR}
            >
              {label}
            </text>
            <rect
              data-testid="marketplace-profit-bar"
              data-marketplace={item.marketplace}
              x={barX}
              y={barY}
              width={barLength}
              height={barHeight}
              fill={fill}
              rx={2}
            >
              <title>{`${label}: прибыль ${formatRub(item.profit_kop)}`}</title>
            </rect>
            <text
              x={valueX}
              y={rowY + rowHeight / 2 + 4}
              fontSize={12}
              fill={textFill}
            >
              {formatRub(item.profit_kop)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Legend() {
  return (
    <div className="expim-chart-legend">
      <span className="expim-chart-legend__item">
        <span
          className="expim-chart-legend__swatch"
          style={{ background: REVENUE_COLOR }}
        />
        Выручка
      </span>
      <span className="expim-chart-legend__item">
        <span
          className="expim-chart-legend__swatch"
          style={{ background: PROFIT_COLOR }}
        />
        Прибыль
      </span>
    </div>
  );
}

export function OverviewTab({ products, marketplaces }: OverviewTabProps) {
  if (marketplaces.length === 0) {
    return (
      <Card className="expim-chart-card">
        <Empty description="Нет данных за выбранный период" />
      </Card>
    );
  }

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} xl={12}>
        <Card
          className="expim-chart-card"
          title="Выручка и прибыль по товарам"
        >
          <Legend />
          <ProductsChart products={products} />
        </Card>
      </Col>
      <Col xs={24} xl={12}>
        <Card
          className="expim-chart-card"
          title="Выручка и прибыль по маркетплейсам"
        >
          <MarketplacesChart marketplaces={marketplaces} />
        </Card>
      </Col>
    </Row>
  );
}
