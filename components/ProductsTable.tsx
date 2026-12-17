'use client';

import { useEffect, useState } from 'react';
import { Button, Drawer, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { calcMarginPct } from '@/lib/accounting';
import { formatDate, formatPercent, formatRub } from '@/lib/format';
import type { Marketplace, ProductReportItem, SaleItem } from '@/lib/types';
import { useTableSort } from '@/lib/use-table-sort';

interface ProductsTableProps {
  items: ProductReportItem[];
  sales: SaleItem[];
  loading?: boolean;
  stale?: boolean;
  resetting?: boolean;
  onOpenSale: (saleId: number) => void;
}

const EMPTY_TEXT = 'Нет данных за выбранный период';

const MARKETPLACE_META: Record<Marketplace, { label: string; className: string }> = {
  ozon: { label: 'Ozon', className: 'expim-tag expim-tag--ozon' },
  wb: { label: 'Wildberries', className: 'expim-tag expim-tag--wb' },
};

const marginComparator = (a: ProductReportItem, b: ProductReportItem) =>
  (a.margin_pct ?? Number.NEGATIVE_INFINITY) - (b.margin_pct ?? Number.NEGATIVE_INFINITY);

const productSalesColumns = (
  onOpenSale: (saleId: number) => void,
  blocked: boolean,
): ColumnsType<SaleItem> => [
  {
    title: 'Дата',
    dataIndex: 'occurred_at',
    key: 'occurred_at',
    render: (value: string) => formatDate(value),
  },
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
    title: 'Количество',
    dataIndex: 'quantity',
    key: 'quantity',
    align: 'right',
    render: (value: number) => `${value} шт`,
  },
  {
    title: 'Цена',
    dataIndex: 'unit_price_kop',
    key: 'unit_price_kop',
    align: 'right',
    render: (value: number) => formatRub(value),
  },
  {
    title: 'Выручка',
    dataIndex: 'revenue_kop',
    key: 'revenue_kop',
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
  {
    title: 'Расходы',
    dataIndex: 'expenses_kop',
    key: 'expenses_kop',
    align: 'right',
    render: (value: number) => formatRub(value),
  },
  {
    title: 'Прибыль',
    dataIndex: 'profit_kop',
    key: 'profit_kop',
    align: 'right',
    render: (value: number) => formatRub(value),
  },
  {
    title: 'Действия',
    key: 'actions',
    render: (_, sale) => (
      <Button
        size="small"
        onClick={() => onOpenSale(sale.id)}
        disabled={blocked}
      >
        Детали
      </Button>
    ),
  },
];

export function ProductsTable({
  items,
  sales,
  loading = false,
  stale = false,
  resetting = false,
  onOpenSale,
}: ProductsTableProps) {
  const [selectedProduct, setSelectedProduct] = useState<ProductReportItem | null>(null);
  const drilldownBlocked = stale || resetting;
  const { applySortOrders, handleTableChange } = useTableSort<ProductReportItem>(
    { profit_kop: 'descend' },
    'products',
  );

  useEffect(() => {
    if (stale) setSelectedProduct(null);
  }, [stale]);

  const columns: ColumnsType<ProductReportItem> = [
    {
      title: 'Товар',
      key: 'product',
      render: (_, item) => (
        <div>
          <Button
            type="link"
            aria-label={`Открыть продажи товара «${item.name}»`}
            disabled={drilldownBlocked}
            onClick={(event) => {
              event.stopPropagation();
              if (!drilldownBlocked) setSelectedProduct(item);
            }}
            style={{ padding: 0, height: 'auto', whiteSpace: 'normal', textAlign: 'left' }}
          >
            <Typography.Text strong>{item.name}</Typography.Text>
          </Button>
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

  const productSales = selectedProduct
    ? sales.filter((sale) => sale.product_id === selectedProduct.product_id)
    : [];

  return (
    <>
      <Table<ProductReportItem>
        className="expim-table"
        key={loading ? 'loading' : 'idle'}
        rowKey="product_id"
        columns={applySortOrders(columns)}
        dataSource={items}
        loading={loading}
        onChange={handleTableChange}
        pagination={false}
        locale={{ emptyText: EMPTY_TEXT }}
        scroll={{ x: 1100 }}
        onRow={(record) => ({
          onClick: () => {
            if (!drilldownBlocked) setSelectedProduct(record);
          },
          style: { cursor: drilldownBlocked ? 'default' : 'pointer' },
        })}
        summary={() => (
          <Table.Summary fixed>
            <Table.Summary.Row>
              {summaryCells.map((cell, index) => (
                <Table.Summary.Cell
                  key={index}
                  index={index}
                  align={index === 0 ? 'left' : 'right'}
                >
                  <strong>{cell}</strong>
                </Table.Summary.Cell>
              ))}
            </Table.Summary.Row>
          </Table.Summary>
        )}
      />
      <Drawer
        className="expim-drawer expim-product-drawer"
        title={selectedProduct ? `Продажи товара «${selectedProduct.name}»` : 'Продажи товара'}
        size={720}
        open={stale ? false : selectedProduct !== null}
        onClose={() => setSelectedProduct(null)}
        destroyOnHidden
      >
        <div className="expim-drawer-body">
          <p className="expim-drawer-hint">
            Продажи выбранного товара за период с раскрытием детализации по каждой
            операции.
          </p>
          <Table<SaleItem>
            className="expim-table expim-drawer-table"
            rowKey="id"
            size="small"
            columns={productSalesColumns(onOpenSale, drilldownBlocked)}
            dataSource={productSales}
            pagination={false}
            locale={{ emptyText: EMPTY_TEXT }}
            scroll={{ x: 'max-content' }}
          />
        </div>
      </Drawer>
    </>
  );
}
