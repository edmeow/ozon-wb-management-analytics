'use client';

import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { calcMarginPct } from '@/lib/accounting';
import { formatPercent, formatRub } from '@/lib/format';
import type { ProductReportItem } from '@/lib/types';

interface ProductsTableProps {
  items: ProductReportItem[];
  loading?: boolean;
}

const EMPTY_TEXT = 'Нет данных за выбранный период';

const marginComparator = (a: ProductReportItem, b: ProductReportItem) =>
  (a.margin_pct ?? Number.NEGATIVE_INFINITY) - (b.margin_pct ?? Number.NEGATIVE_INFINITY);

export function ProductsTable({ items, loading = false }: ProductsTableProps) {
  const columns: ColumnsType<ProductReportItem> = [
    {
      title: 'Товар',
      key: 'product',
      render: (_, item) => (
        <div>
          <Typography.Text strong>{item.name}</Typography.Text>
          <div style={{ fontSize: 12, color: '#8c8c8c' }}>{item.internal_sku}</div>
        </div>
      ),
      sorter: (a, b) => a.name.localeCompare(b.name, 'ru'),
    },
    {
      title: 'Продано',
      dataIndex: 'quantity_sold',
      key: 'quantity_sold',
      align: 'right',
      sorter: (a, b) => a.quantity_sold - b.quantity_sold,
      render: (value: number) => `${value} шт`,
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
      defaultSortOrder: 'descend',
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
    {
      title: 'Остаток',
      dataIndex: 'stock_quantity',
      key: 'stock_quantity',
      align: 'right',
      sorter: (a, b) => a.stock_quantity - b.stock_quantity,
      render: (value: number) => `${value} шт`,
    },
    {
      title: 'Стоимость остатка',
      dataIndex: 'stock_value_kop',
      key: 'stock_value_kop',
      align: 'right',
      sorter: (a, b) => a.stock_value_kop - b.stock_value_kop,
      render: (value: number) => formatRub(value),
    },
  ];

  const totals = items.reduce(
    (acc, item) => ({
      quantity_sold: acc.quantity_sold + item.quantity_sold,
      revenue_kop: acc.revenue_kop + item.revenue_kop,
      cost_kop: acc.cost_kop + item.cost_kop,
      expenses_kop: acc.expenses_kop + item.expenses_kop,
      profit_kop: acc.profit_kop + item.profit_kop,
      stock_quantity: acc.stock_quantity + item.stock_quantity,
      stock_value_kop: acc.stock_value_kop + item.stock_value_kop,
    }),
    {
      quantity_sold: 0,
      revenue_kop: 0,
      cost_kop: 0,
      expenses_kop: 0,
      profit_kop: 0,
      stock_quantity: 0,
      stock_value_kop: 0,
    },
  );
  const totalMargin = calcMarginPct(totals.revenue_kop, totals.profit_kop);

  const summaryCells = [
    'Итого',
    `${totals.quantity_sold} шт`,
    formatRub(totals.revenue_kop),
    formatRub(totals.cost_kop),
    formatRub(totals.expenses_kop),
    formatRub(totals.profit_kop),
    formatPercent(totalMargin),
    `${totals.stock_quantity} шт`,
    formatRub(totals.stock_value_kop),
  ];

  return (
    <Table<ProductReportItem>
      rowKey="product_id"
      columns={columns}
      dataSource={items}
      loading={loading}
      pagination={false}
      locale={{ emptyText: EMPTY_TEXT }}
      scroll={{ x: 1100 }}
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
