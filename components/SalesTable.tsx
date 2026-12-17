'use client';

import { useEffect, useRef, useState } from 'react';
import type { Key } from 'react';
import { Alert, Button, Descriptions, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { apiFetch } from '@/lib/client-api';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type {
  Marketplace,
  SaleDetailsAllocation,
  SaleDetailsResponse,
  SaleItem,
} from '@/lib/types';

interface SalesTableProps {
  items: SaleItem[];
  loading?: boolean;
  stale?: boolean;
  resetting?: boolean;
  onOpenDetails: (saleId: number) => void;
}

const EMPTY_TEXT = 'Нет данных за выбранный период';

const MARKETPLACE_META: Record<Marketplace, { label: string; color: string }> = {
  ozon: { label: 'Ozon', color: 'blue' },
  wb: { label: 'Wildberries', color: 'purple' },
};

const allocationColumns: ColumnsType<SaleDetailsAllocation> = [
  {
    title: 'Партия',
    dataIndex: 'stock_lot_id',
    key: 'stock_lot_id',
    render: (value: number) => `№${value}`,
  },
  {
    title: 'Дата партии',
    dataIndex: 'lot_date',
    key: 'lot_date',
    render: (value: string) => formatDate(value),
  },
  {
    title: 'Количество',
    dataIndex: 'quantity',
    key: 'quantity',
    align: 'right',
    render: (value: number) => `${value} шт`,
  },
  {
    title: 'Себестоимость ед.',
    dataIndex: 'unit_cost_kop',
    key: 'unit_cost_kop',
    align: 'right',
    render: (value: number) => formatRub(value),
  },
  {
    title: 'Себестоимость',
    dataIndex: 'cost_kop',
    key: 'cost_kop',
    align: 'right',
    render: (value: number) => formatRub(value),
  },
];

export function SalesTable({
  items,
  loading = false,
  stale = false,
  resetting = false,
  onOpenDetails,
}: SalesTableProps) {
  const [expandedRowKeys, setExpandedRowKeys] = useState<readonly Key[]>([]);
  const [detailsCache, setDetailsCache] = useState<Record<number, SaleDetailsResponse>>({});
  const [detailsLoading, setDetailsLoading] = useState<Record<number, boolean>>({});
  const [detailsErrors, setDetailsErrors] = useState<Record<number, string>>({});
  const [activeDetailsId, setActiveDetailsId] = useState<number | null>(null);
  const generationRef = useRef(0);
  const requestSeqRef = useRef(0);
  const requestTokensRef = useRef<Record<number, number>>({});

  useEffect(() => {
    generationRef.current += 1;
    requestSeqRef.current += 1;
    requestTokensRef.current = {};
    setExpandedRowKeys([]);
    setDetailsCache({});
    setDetailsLoading({});
    setDetailsErrors({});
    setActiveDetailsId(null);
  }, [items, stale]);

  const loadDetails = async (saleId: number) => {
    if (stale) return;
    const generation = generationRef.current;
    const requestId = ++requestSeqRef.current;
    requestTokensRef.current[saleId] = requestId;
    const isCurrent = () =>
      !stale &&
      generationRef.current === generation &&
      requestTokensRef.current[saleId] === requestId;

    setDetailsLoading((prev) => ({ ...prev, [saleId]: true }));
    setDetailsErrors((prev) => {
      if (!(saleId in prev)) return prev;
      const next = { ...prev };
      delete next[saleId];
      return next;
    });
    try {
      const data = await apiFetch<SaleDetailsResponse>(`/api/sales/${saleId}/details`);
      if (!isCurrent()) return;
      setDetailsCache((prev) => ({ ...prev, [saleId]: data }));
      setDetailsLoading((prev) => ({ ...prev, [saleId]: false }));
    } catch (err) {
      if (!isCurrent()) return;
      setDetailsErrors((prev) => ({
        ...prev,
        [saleId]: err instanceof Error ? err.message : 'Не удалось выполнить запрос',
      }));
      setDetailsLoading((prev) => ({ ...prev, [saleId]: false }));
    }
  };

  const handleExpand = (expanded: boolean, record: SaleItem) => {
    if (stale || resetting) return;
    setExpandedRowKeys((prev) =>
      expanded ? [record.id] : prev.filter((key) => key !== record.id),
    );
    setActiveDetailsId((prev) => (expanded ? record.id : prev === record.id ? null : prev));
    if (expanded && !detailsCache[record.id]) {
      void loadDetails(record.id);
    }
  };

  const renderExpanded = (record: SaleItem) => {
    if (stale || loading || resetting) return null;
    const entry = detailsCache[record.id];
    const isLoading = detailsLoading[record.id] === true;
    const error = detailsErrors[record.id];
    if (error) {
      return (
        <Alert
          type="error"
          showIcon
          title="Не удалось загрузить детали продажи"
          description={error}
        />
      );
    }
    if (isLoading || !entry) {
      if (activeDetailsId !== record.id) return null;
      return (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
          <Spin />
        </div>
      );
    }

    const data = entry;
    return (
      <Space orientation="vertical" size="middle" style={{ display: 'flex' }}>
        <Table<SaleDetailsAllocation>
          size="small"
          rowKey="id"
          columns={allocationColumns}
          dataSource={data.allocations}
          pagination={false}
          locale={{ emptyText: 'Нет списаний' }}
          scroll={{ x: 'max-content' }}
        />
        <Descriptions
          title="Расходы"
          size="small"
          column={2}
          bordered
          items={[
            {
              key: 'commission',
              label: 'Комиссия',
              children: formatRub(data.expenses.commission_kop),
            },
            {
              key: 'logistics',
              label: 'Логистика',
              children: formatRub(data.expenses.logistics_kop),
            },
            {
              key: 'advertising',
              label: 'Реклама',
              children: formatRub(data.expenses.advertising_kop),
            },
            {
              key: 'total',
              label: 'Итого',
              children: <strong>{formatRub(data.expenses.total_kop)}</strong>,
            },
          ]}
        />
      </Space>
    );
  };

  const columns: ColumnsType<SaleItem> = [
    {
      title: 'Дата',
      dataIndex: 'occurred_at',
      key: 'occurred_at',
      sorter: (a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id - b.id,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Площадка',
      dataIndex: 'marketplace',
      key: 'marketplace',
      sorter: (a, b) => a.marketplace.localeCompare(b.marketplace),
      render: (value: Marketplace) => {
        const meta = MARKETPLACE_META[value];
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Номер',
      dataIndex: 'sale_number',
      key: 'sale_number',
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
      title: 'Цена',
      dataIndex: 'unit_price_kop',
      key: 'unit_price_kop',
      align: 'right',
      sorter: (a, b) => a.unit_price_kop - b.unit_price_kop,
      render: (value: number) => formatRub(value),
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
      sorter: (a, b) =>
        (a.margin_pct ?? Number.NEGATIVE_INFINITY) -
        (b.margin_pct ?? Number.NEGATIVE_INFINITY),
      render: (value: number | null) => formatPercent(value),
    },
    {
      title: 'Действия',
      key: 'actions',
      fixed: 'right',
      render: (_, record) => (
        <Button
          size="small"
          onClick={() => onOpenDetails(record.id)}
          disabled={stale || resetting}
        >
          Детали
        </Button>
      ),
    },
  ];

  return (
    <Table<SaleItem>
      key={loading && resetting ? 'reset-loading' : 'table'}
      rowKey="id"
      columns={columns}
      dataSource={items}
      loading={loading}
      pagination={false}
      locale={{ emptyText: EMPTY_TEXT }}
      scroll={{ x: 'max-content' }}
      expandable={{
        expandedRowKeys,
        onExpand: handleExpand,
        expandedRowRender: renderExpanded,
        rowExpandable: () => !stale && !resetting,
      }}
    />
  );
}
