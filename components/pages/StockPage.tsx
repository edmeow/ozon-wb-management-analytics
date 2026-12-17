'use client';

import { Alert, Button, Card, DatePicker, Space, Typography } from 'antd';
import { useDashboard } from '@/components/DashboardProvider';
import { StockTable } from '@/components/StockTable';
import { formatDate } from '@/lib/format';

export function StockPage() {
  const {
    stock,
    stockDateInput,
    setStockDateInput,
    loading,
    stockLoading,
    stockError,
    viewStale,
    resetting,
    handleApplyStockDate,
  } = useDashboard();

  return (
    <section className="expim-page">
      <header className="expim-page-header">
        <span className="expim-eyebrow">Партии и FIFO</span>
        <h2 className="expim-page-title">Остатки</h2>
        <p className="expim-page-description">
          Остатки по партиям и их стоимость на выбранную дату. Можно выбрать
          другую дату и применить её к таблице.
        </p>
      </header>
      <Card className="expim-stock-toolbar" styles={{ body: { padding: 16 } }}>
        <Space orientation="vertical" size="middle" style={{ display: 'flex' }}>
          <div className="expim-stock-toolbar__row">
            <Typography.Text strong>
              {`Остатки на ${formatDate(stock.date)}`}
            </Typography.Text>
            <Space wrap>
              <DatePicker
                aria-label="Дата остатков"
                format="DD.MM.YYYY"
                value={stockDateInput}
                onChange={(value) => setStockDateInput(value)}
                allowClear={false}
                disabled={loading || stockLoading || resetting || viewStale}
              />
              <Button
                type="primary"
                onClick={() => void handleApplyStockDate()}
                disabled={
                  !stockDateInput || loading || stockLoading || resetting || viewStale
                }
              >
                На дату
              </Button>
            </Space>
          </div>
          {stockError && (
            <Alert
              type="error"
              showIcon
              title="Не удалось загрузить остатки"
              description={stockError}
            />
          )}
        </Space>
      </Card>
      <Card className="expim-table-card" styles={{ body: { padding: 0 } }}>
        <StockTable
          data={stock}
          loading={loading || stockLoading}
          resetting={resetting}
        />
      </Card>
    </section>
  );
}
