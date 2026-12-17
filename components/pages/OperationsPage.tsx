'use client';

import { Button, Space, Tabs } from 'antd';
import { useDashboard } from '@/components/DashboardProvider';
import { ReceiptsTable } from '@/components/ReceiptsTable';
import { SalesTable } from '@/components/SalesTable';

export function OperationsPage() {
  const {
    sales,
    receipts,
    loading,
    viewStale,
    resetting,
    saleDetailsId,
    saleDetailsStore,
    setSaleOpen,
    setReceiptOpen,
    handleOpenSaleDetails,
  } = useDashboard();
  const actionsDisabled = loading || resetting || viewStale;

  return (
    <Space orientation="vertical" size="middle" style={{ display: 'flex' }}>
      <Space wrap>
        <Button
          type="primary"
          onClick={() => setSaleOpen(true)}
          disabled={actionsDisabled}
        >
          Добавить продажу
        </Button>
        <Button
          type="primary"
          onClick={() => setReceiptOpen(true)}
          disabled={actionsDisabled}
        >
          Добавить поступление
        </Button>
      </Space>
      <Tabs
        items={[
          {
            key: 'sales',
            label: 'Продажи',
            children: (
              <SalesTable
                items={sales.items}
                loading={loading}
                stale={viewStale}
                resetting={resetting}
                openSaleId={saleDetailsId}
                detailsStore={saleDetailsStore}
                onOpenDetails={handleOpenSaleDetails}
              />
            ),
          },
          {
            key: 'receipts',
            label: 'Поступления',
            children: <ReceiptsTable items={receipts.items} loading={loading} />,
          },
        ]}
      />
    </Space>
  );
}
