'use client';

import { Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { calcMarginPct } from '@/lib/accounting';
import { formatPercent, formatRub } from '@/lib/format';
import type { Marketplace, MarketplaceReportItem } from '@/lib/types';
import { useTableSort } from '@/lib/use-table-sort';

interface MarketplacesTableProps {
  items: MarketplaceReportItem[];
  loading?: boolean;
}

const EMPTY_TEXT = 'Нет данных за выбранный период';

const MARKETPLACE_META: Record<Marketplace, { label: string; className: string }> = {
  ozon: { label: 'Ozon', className: 'expim-tag expim-tag--ozon' },
  wb: { label: 'Wildberries', className: 'expim-tag expim-tag--wb' },
};

const marginComparator = (a: MarketplaceReportItem, b: MarketplaceReportItem) =>
  (a.margin_pct ?? Number.NEGATIVE_INFINITY) - (b.margin_pct ?? Number.NEGATIVE_INFINITY);

export function MarketplacesTable({
  items,
  loading = false,
}: MarketplacesTableProps) {
  const { applySortOrders, handleTableChange } = useTableSort<MarketplaceReportItem>({}, 'marketplaces');
  const columns: ColumnsType<MarketplaceReportItem> = [
    {
      title: 'Площадка',
      dataIndex: 'marketplace',
      key: 'marketplace',
      render: (value: Marketplace) => {
        const meta = MARKETPLACE_META[value];
        return <Tag className={meta.className}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Выручка',
      dataIndex: 'revenue_kop',
      key: 'revenue_kop',
      align: 'right',
      sorter: (a, b) => a.revenue_kop - b.revenue_kop,
      render: (value: number) => formatRub(value),
    },
    {
      title: 'Себестоимость',
      dataIndex: 'cost_kop',
      key: 'cost_kop',
      align: 'right',
      sorter: (a, b) => a.cost_kop - b.cost_kop,
      render: (value: number) => formatRub(value),
    },
    {
      title: 'Расходы',
      dataIndex: 'expenses_kop',
      key: 'expenses_kop',
      align: 'right',
      sorter: (a, b) => a.expenses_kop - b.expenses_kop,
      render: (value: number) => formatRub(value),
    },
    {
      title: 'Прибыль',
      dataIndex: 'profit_kop',
      key: 'profit_kop',
      align: 'right',
      sorter: (a, b) => a.profit_kop - b.profit_kop,
      render: (value: number) => formatRub(value),
    },
    {
      title: 'Маржинальность',
      dataIndex: 'margin_pct',
      key: 'margin_pct',
      align: 'right',
      sorter: marginComparator,
      render: (value: number | null) => formatPercent(value),
    },
  ];

  const totals = items.reduce(
    (acc, item) => ({
      revenue_kop: acc.revenue_kop + item.revenue_kop,
      cost_kop: acc.cost_kop + item.cost_kop,
      expenses_kop: acc.expenses_kop + item.expenses_kop,
      profit_kop: acc.profit_kop + item.profit_kop,
    }),
    { revenue_kop: 0, cost_kop: 0, expenses_kop: 0, profit_kop: 0 },
  );
  const totalMargin = calcMarginPct(totals.revenue_kop, totals.profit_kop);

  const summaryCells = [
    'Итого',
    formatRub(totals.revenue_kop),
    formatRub(totals.cost_kop),
    formatRub(totals.expenses_kop),
    formatRub(totals.profit_kop),
    formatPercent(totalMargin),
  ];

  return (
    <Table<MarketplaceReportItem>
      className="expim-table"
      key={loading ? 'loading' : 'idle'}
      rowKey="marketplace"
      columns={applySortOrders(columns)}
      dataSource={items}
      loading={loading}
      onChange={handleTableChange}
      pagination={false}
      locale={{ emptyText: EMPTY_TEXT }}
      summary={() => (
        <Table.Summary fixed>
          <Table.Summary.Row>
            {summaryCells.map((cell, index) => (
              <Table.Summary.Cell key={index} index={index} align={index === 0 ? 'left' : 'right'}>
                <strong>{cell}</strong>
              </Table.Summary.Cell>
            ))}
          </Table.Summary.Row>
        </Table.Summary>
      )}
    />
  );
}
