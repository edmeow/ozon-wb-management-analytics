'use client';

import { Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatDate, formatRub } from '@/lib/format';
import type { StockItem, StockResponse } from '@/lib/types';
import { useTableSort } from '@/lib/use-table-sort';

interface StockTableProps {
  data: StockResponse;
  loading?: boolean;
  resetting?: boolean;
}

const EMPTY_TEXT = 'Нет данных на выбранную дату';

export function StockTable({
  data,
  loading = false,
  resetting = false,
}: StockTableProps) {
  const { applySortOrders, handleTableChange } = useTableSort<StockItem>({}, 'stock');
  const columns: ColumnsType<StockItem> = [
    {
      title: 'Товар',
      key: 'product',
      render: (_, item) => (
        <div>
          <Typography.Text strong>{item.product_name}</Typography.Text>
          <div style={{ fontSize: 12, color: '#8c8c8c' }}>{item.internal_sku}</div>
        </div>
      ),
      sorter: (a, b) => a.product_name.localeCompare(b.product_name, 'ru'),
    },
    {
      title: 'Партия',
      dataIndex: 'lot_id',
      key: 'lot_id',
      align: 'right',
      sorter: (a, b) => a.lot_id - b.lot_id,
      render: (value: number) => `№${value}`,
    },
    {
      title: 'Дата партии',
      dataIndex: 'lot_date',
      key: 'lot_date',
      sorter: (a, b) => a.lot_date.localeCompare(b.lot_date),
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Получено',
      dataIndex: 'quantity_received',
      key: 'quantity_received',
      align: 'right',
      sorter: (a, b) => a.quantity_received - b.quantity_received,
      render: (value: number) => `${value} шт`,
    },
    {
      title: 'Израсходовано',
      dataIndex: 'quantity_used',
      key: 'quantity_used',
      align: 'right',
      sorter: (a, b) => a.quantity_used - b.quantity_used,
      render: (value: number) => `${value} шт`,
    },
    {
      title: 'Остаток',
      dataIndex: 'quantity_remaining',
      key: 'quantity_remaining',
      align: 'right',
      sorter: (a, b) => a.quantity_remaining - b.quantity_remaining,
      render: (value: number) => (
        <span>
          {value} шт
          {value === 0 && (
            <Tag className="expim-tag expim-tag--muted" style={{ marginLeft: 8 }}>
              израсходована
            </Tag>
          )}
        </span>
      ),
    },
    {
      title: 'Себестоимость ед.',
      dataIndex: 'unit_cost_kop',
      key: 'unit_cost_kop',
      align: 'right',
      sorter: (a, b) => a.unit_cost_kop - b.unit_cost_kop,
      render: (value: number) => formatRub(value),
    },
    {
      title: 'Стоимость остатка',
      dataIndex: 'value_kop',
      key: 'value_kop',
      align: 'right',
      sorter: (a, b) => a.value_kop - b.value_kop,
      render: (value: number) => formatRub(value),
    },
  ];

  const summaryCells = [
    'Итого',
    '',
    '',
    '',
    '',
    `${data.totals.quantity_remaining} шт`,
    '',
    formatRub(data.totals.value_kop),
  ];

  return (
    <Table<StockItem>
      className="expim-table"
      key={resetting ? (loading ? 'reset-loading' : 'reset') : 'table'}
      rowKey={(item) => `${item.lot_id}`}
      columns={applySortOrders(columns)}
      dataSource={data.items}
      loading={loading}
      onChange={handleTableChange}
      pagination={false}
      locale={{ emptyText: EMPTY_TEXT }}
      scroll={{ x: 'max-content' }}
      summary={() => (
        <Table.Summary fixed>
          <Table.Summary.Row>
            {summaryCells.map((cell, index) => (
              <Table.Summary.Cell key={index} index={index} align={index === 0 ? 'left' : 'right'}>
                <strong>{cell || '\u00A0'}</strong>
              </Table.Summary.Cell>
            ))}
          </Table.Summary.Row>
        </Table.Summary>
      )}
    />
  );
}
