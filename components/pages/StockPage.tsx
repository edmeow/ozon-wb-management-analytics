'use client';

import { Alert, Button, DatePicker, Space, Typography } from 'antd';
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
    <Space orientation="vertical" size="middle" style={{ display: 'flex' }}>
      <Typography.Text strong>{`Остатки на ${formatDate(stock.date)}`}</Typography.Text>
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
      {stockError && (
        <Alert
          type="error"
          showIcon
          title="Не удалось загрузить остатки"
          description={stockError}
        />
      )}
      <StockTable
        data={stock}
        loading={loading || stockLoading}
        resetting={resetting}
      />
    </Space>
  );
}
