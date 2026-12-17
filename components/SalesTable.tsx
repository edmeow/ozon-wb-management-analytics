'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Descriptions, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { apiFetch } from '@/lib/client-api';
import {
  EMPTY_SALES_TABLE_UI,
  useDashboardUiStore,
  type SalesTableUiState,
} from '@/lib/dashboard-ui-store';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type { SaleDetailsStore } from '@/lib/sale-details-store';
import type {
  Marketplace,
  SaleDetailsAllocation,
  SaleDetailsResponse,
  SaleItem,
} from '@/lib/types';
import { useTableSort } from '@/lib/use-table-sort';

interface SalesTableProps {
  items: SaleItem[];
  loading?: boolean;
  stale?: boolean;
  resetting?: boolean;
  openSaleId?: number | null;
  detailsStore?: SaleDetailsStore;
  onOpenDetails: (saleId: number) => void;
}

const EMPTY_TEXT = 'Нет данных за выбранный период';

const MARKETPLACE_META: Record<Marketplace, { label: string; className: string }> = {
  ozon: { label: 'Ozon', className: 'expim-tag expim-tag--ozon' },
  wb: { label: 'Wildberries', className: 'expim-tag expim-tag--wb' },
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
  openSaleId = null,
  detailsStore,
  onOpenDetails,
}: SalesTableProps) {
  const uiStore = useDashboardUiStore();
  const [localUiState, setLocalUiState] = useState<SalesTableUiState>(EMPTY_SALES_TABLE_UI);
  const subscribe = useCallback(
    (listener: () => void) => (uiStore ? uiStore.subscribe(listener) : () => {}),
    [uiStore],
  );
  const getSnapshot = useCallback(
    () => (uiStore ? uiStore.getSalesTableState() : EMPTY_SALES_TABLE_UI),
    [uiStore],
  );
  const storedUiState = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const uiState = uiStore ? storedUiState : localUiState;
  const updateUiState = useCallback(
    (updater: (prev: SalesTableUiState) => SalesTableUiState) => {
      if (uiStore) {
        uiStore.setSalesTableState(updater);
      } else {
        setLocalUiState(updater);
      }
    },
    [uiStore],
  );
  const {
    expandedRowKeys,
    detailsCache,
    detailsLoading,
    detailsErrors,
    activeDetailsId,
  } = uiState;
  const { applySortOrders, handleTableChange } = useTableSort<SaleItem>({}, 'sales');
  const generationRef = useRef(0);
  const requestSeqRef = useRef(0);
  const requestTokensRef = useRef<Record<number, number>>({});
  const prevItemsRef = useRef(items);
  const prevStaleRef = useRef(stale);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const itemsChanged = prevItemsRef.current !== items;
    const staleChanged = prevStaleRef.current !== stale;
    prevItemsRef.current = items;
    prevStaleRef.current = stale;
    if (!itemsChanged && !staleChanged) return;
    generationRef.current += 1;
    requestSeqRef.current += 1;
    requestTokensRef.current = {};
    updateUiState(() => ({
      expandedRowKeys: [],
      detailsCache: {},
      detailsLoading: {},
      detailsErrors: {},
      activeDetailsId: null,
    }));
  }, [items, stale, updateUiState]);

  const loadDetails = useCallback(
    async (saleId: number) => {
      if (stale || resetting) return;
      const generation = generationRef.current;
      const requestId = ++requestSeqRef.current;
      requestTokensRef.current[saleId] = requestId;
      const viewVersion = uiStore?.getSalesViewVersion();
      const isCurrent = () =>
        !stale &&
        generationRef.current === generation &&
        requestTokensRef.current[saleId] === requestId &&
        (!uiStore || uiStore.getSalesViewVersion() === viewVersion);

      updateUiState((prev) => {
        const nextErrors = { ...prev.detailsErrors };
        delete nextErrors[saleId];
        return {
          ...prev,
          detailsLoading: { ...prev.detailsLoading, [saleId]: true },
          detailsErrors: nextErrors,
        };
      });
      try {
        const request = detailsStore
          ? detailsStore.load(saleId)
          : apiFetch<SaleDetailsResponse>(`/api/sales/${saleId}/details`);
        const data = await request;
        if (!isCurrent()) return;
        if (!uiStore && !mountedRef.current) return;
        updateUiState((prev) => ({
          ...prev,
          detailsCache: { ...prev.detailsCache, [saleId]: data },
          detailsLoading: { ...prev.detailsLoading, [saleId]: false },
        }));
      } catch (err) {
        if (!isCurrent()) return;
        if (!uiStore && !mountedRef.current) return;
        updateUiState((prev) => ({
          ...prev,
          detailsErrors: {
            ...prev.detailsErrors,
            [saleId]: err instanceof Error ? err.message : 'Не удалось выполнить запрос',
          },
          detailsLoading: { ...prev.detailsLoading, [saleId]: false },
        }));
      }
    },
    [detailsStore, resetting, stale, uiStore, updateUiState],
  );

  useEffect(() => {
    if (stale || resetting || loading) return;
    for (const key of expandedRowKeys) {
      const saleId = Number(key);
      if (
        !detailsCache[saleId] &&
        !detailsLoading[saleId] &&
        !detailsErrors[saleId]
      ) {
        void loadDetails(saleId);
      }
    }
    // Rehydrate persisted expanded rows when the view becomes active again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, resetting, loading, loadDetails]);

  const handleExpand = (expanded: boolean, record: SaleItem) => {
    if (stale || resetting) return;
    updateUiState((prev) => ({
      ...prev,
      expandedRowKeys: expanded
        ? [...prev.expandedRowKeys, record.id]
        : prev.expandedRowKeys.filter((key) => key !== record.id),
      activeDetailsId: expanded
        ? record.id
        : prev.activeDetailsId === record.id
          ? null
          : prev.activeDetailsId,
    }));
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
      const pendingExpandedIds = expandedRowKeys
        .map((key) => Number(key))
        .filter((id) => detailsLoading[id] === true);
      const activeSpinnerId =
        openSaleId === null
          ? pendingExpandedIds.includes(activeDetailsId ?? -1)
            ? activeDetailsId
            : (pendingExpandedIds[0] ?? null)
          : null;
      if (activeSpinnerId !== record.id) {
        return isLoading ? (
          <Typography.Text type="secondary">Загрузка…</Typography.Text>
        ) : null;
      }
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
          className="expim-table"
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
        return <Tag className={meta.className}>{meta.label}</Tag>;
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
      className="expim-table"
      key={loading ? 'loading' : 'idle'}
      rowKey="id"
      columns={applySortOrders(columns)}
      dataSource={items}
      loading={loading}
      onChange={handleTableChange}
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
