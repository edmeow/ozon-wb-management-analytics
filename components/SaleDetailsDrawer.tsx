'use client';

import { useEffect, useState } from 'react';
import { Alert, Col, Descriptions, Drawer, Row, Spin, Statistic, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { apiFetch, ClientApiError } from '@/lib/client-api';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type { SaleDetailsStore } from '@/lib/sale-details-store';
import type {
  Marketplace,
  SaleDetailsAllocation,
  SaleDetailsResponse,
} from '@/lib/types';

interface SaleDetailsDrawerProps {
  saleId: number | null;
  stale?: boolean;
  resetting?: boolean;
  detailsStore?: SaleDetailsStore;
  onClose: () => void;
}

const MARKETPLACE_META: Record<Marketplace, { label: string; color: string }> = {
  ozon: { label: 'Ozon', color: 'blue' },
  wb: { label: 'Wildberries', color: 'purple' },
};

interface DrawerError {
  notFound: boolean;
  message: string;
}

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

export function SaleDetailsDrawer({
  saleId,
  stale = false,
  resetting = false,
  detailsStore,
  onClose,
}: SaleDetailsDrawerProps) {
  const [data, setData] = useState<SaleDetailsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<DrawerError | null>(null);
  const activeSaleId = stale || resetting ? null : saleId;

  useEffect(() => {
    if (activeSaleId === null) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const cached = detailsStore?.getCached(activeSaleId);
    setData(cached ?? null);
    setError(null);
    if (cached) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const request = detailsStore
      ? detailsStore.load(activeSaleId)
      : apiFetch<SaleDetailsResponse>(`/api/sales/${activeSaleId}/details`);
    request
      .then((response) => {
        if (cancelled) return;
        setData(response);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ClientApiError && err.status === 404) {
          setError({ notFound: true, message: 'Продажа не найдена' });
        } else {
          setError({
            notFound: false,
            message: err instanceof Error ? err.message : 'Не удалось выполнить запрос',
          });
        }
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSaleId, detailsStore]);

  const renderBody = () => {
    if (
      loading ||
      (activeSaleId !== null &&
        !data &&
        !error &&
        detailsStore?.isPending(activeSaleId) === true)
    ) {
      return (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
          <Spin />
        </div>
      );
    }

    if (error) {
      if (error.notFound) {
        return <Alert type="error" showIcon title="Продажа не найдена" />;
      }
      return (
        <Alert
          type="error"
          showIcon
          title="Не удалось загрузить детали продажи"
          description={error.message}
        />
      );
    }

    if (!data) return null;

    const marketplace = MARKETPLACE_META[data.sale.marketplace];

    return (
      <>
        <Descriptions
          title="Продажа"
          size="small"
          column={2}
          bordered
          items={[
            {
              key: 'occurred_at',
              label: 'Дата',
              children: formatDate(data.sale.occurred_at),
            },
            {
              key: 'marketplace',
              label: 'Площадка',
              children: <Tag color={marketplace.color}>{marketplace.label}</Tag>,
            },
            {
              key: 'sale_number',
              label: 'Номер',
              children: data.sale.sale_number ?? '—',
            },
            {
              key: 'product',
              label: 'Товар',
              children: data.line.product_name,
            },
            {
              key: 'quantity',
              label: 'Количество',
              children: `${data.line.quantity} шт`,
            },
            {
              key: 'unit_price',
              label: 'Цена',
              children: formatRub(data.line.unit_price_kop),
            },
            {
              key: 'revenue',
              label: 'Выручка',
              children: formatRub(data.line.revenue_kop),
              span: 2,
            },
          ]}
        />

        <Table<SaleDetailsAllocation>
          style={{ marginTop: 16 }}
          size="small"
          rowKey="id"
          columns={allocationColumns}
          dataSource={data.allocations}
          pagination={false}
          locale={{ emptyText: 'Нет данных' }}
          scroll={{ x: 'max-content' }}
        />

        <Descriptions
          title="Расходы"
          size="small"
          column={2}
          bordered
          style={{ marginTop: 16 }}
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

        <Row gutter={16} style={{ marginTop: 16 }}>
          <Col span={8}>
            <Statistic title="Себестоимость" value={formatRub(data.totals.cost_kop)} />
          </Col>
          <Col span={8}>
            <Statistic
              title="Прибыль"
              value={formatRub(data.totals.profit_kop)}
              styles={{ content: { color: data.totals.profit_kop >= 0 ? '#3f8600' : '#cf1322' } }}
            />
          </Col>
          <Col span={8}>
            <Statistic title="Маржинальность" value={formatPercent(data.totals.margin_pct)} />
          </Col>
        </Row>
      </>
    );
  };

  return (
    <Drawer
      title="Детализация продажи"
      size={640}
      open={activeSaleId !== null}
      onClose={onClose}
      destroyOnHidden
    >
      {renderBody()}
    </Drawer>
  );
}
