'use client';

import { Button, Card, Space, Tabs } from 'antd';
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
    <section className="expim-page">
      <header className="expim-page-header">
        <span className="expim-eyebrow">Движение товара</span>
        <h2 className="expim-page-title">Операции</h2>
        <p className="expim-page-description">
          Продажи и поступления. Разворачивайте строки продаж, чтобы увидеть
          FIFO-списания и структуру расходов.
        </p>
      </header>
      <Card
        className="expim-table-card expim-operations-card"
        styles={{ body: { padding: '16px 20px 8px' } }}
      >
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
                children: (
                  <ReceiptsTable items={receipts.items} loading={loading} />
                ),
              },
            ]}
          />
        </Space>
      </Card>
    </section>
  );
}
