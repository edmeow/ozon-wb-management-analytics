'use client';

import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatDate, formatRub } from '@/lib/format';
import type { ReceiptItem } from '@/lib/types';
import { useTableSort } from '@/lib/use-table-sort';

interface ReceiptsTableProps {
  items: ReceiptItem[];
  loading?: boolean;
}

const EMPTY_TEXT = 'Нет данных за выбранный период';

export function ReceiptsTable({
  items,
  loading = false,
}: ReceiptsTableProps) {
  const { applySortOrders, handleTableChange } = useTableSort<ReceiptItem>({}, 'receipts');
  const columns: ColumnsType<ReceiptItem> = [
    {
      title: 'Дата',
      dataIndex: 'occurred_at',
      key: 'occurred_at',
      sorter: (a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id - b.id,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Номер',
      dataIndex: 'receipt_number',
      key: 'receipt_number',
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Поставщик',
      dataIndex: 'supplier',
      key: 'supplier',
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Товар',
      dataIndex: 'product_name',
      key: 'product_name',
      render: (value: string) => <Typography.Text strong>{value}</Typography.Text>,
    },
    {
      title: 'Кол-во',
      dataIndex: 'quantity',
      key: 'quantity',
      align: 'right',
      sorter: (a, b) => a.quantity - b.quantity,
      render: (value: number) => `${value} шт`,
    },
    {
      title: 'Цена закупки',
      dataIndex: 'unit_cost_kop',
      key: 'unit_cost_kop',
      align: 'right',
      sorter: (a, b) => a.unit_cost_kop - b.unit_cost_kop,
      render: (value: number) => formatRub(value),
    },
    {
      title: 'Сумма',
      dataIndex: 'total_cost_kop',
      key: 'total_cost_kop',
      align: 'right',
      sorter: (a, b) => a.total_cost_kop - b.total_cost_kop,
      render: (value: number) => formatRub(value),
    },
    {
      title: 'Партия',
      key: 'lot',
      render: (_, item) => `№${item.lot_id} от ${formatDate(item.lot_date)}`,
      sorter: (a, b) => a.lot_date.localeCompare(b.lot_date) || a.lot_id - b.lot_id,
    },
  ];

  return (
    <Table<ReceiptItem>
      className="expim-table"
      key={loading ? 'loading' : 'idle'}
      rowKey={(item) => `${item.id}-${item.lot_id}`}
      columns={applySortOrders(columns)}
      dataSource={items}
      loading={loading}
      onChange={handleTableChange}
      pagination={false}
      locale={{ emptyText: EMPTY_TEXT }}
      scroll={{ x: 'max-content' }}
    />
  );
}
