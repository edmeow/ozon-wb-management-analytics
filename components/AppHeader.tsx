'use client';

import { Button, DatePicker, Layout, Popconfirm, Space, Spin, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { MenuIcon, PlusIcon, ResetIcon } from '@/components/icons';
import type { Period } from '@/lib/types';

// App Router: initialize Day.js Russian locale in a client module so the
// browser calendar (months/weekdays) uses Russian, not only Ant Design labels.
dayjs.locale('ru');

const { RangePicker } = DatePicker;

const PRESETS = [
  {
    label: 'Весь период',
    value: [dayjs('2025-12-01'), dayjs('2025-12-07')] as [Dayjs, Dayjs],
  },
  {
    label: 'Декабрь 2025',
    value: [dayjs('2025-12-01'), dayjs('2025-12-31')] as [Dayjs, Dayjs],
  },
];

interface AppHeaderProps {
  period: Period;
  loading: boolean;
  resetting: boolean;
  stale?: boolean;
  title?: string;
  subtitle?: string;
  onOpenMenu?: () => void;
  onPeriodChange: (from: string, to: string) => void;
  onAddReceipt: () => void;
  onAddSale: () => void;
  onReset: () => void;
}

export function AppHeader({
  period,
  loading,
  resetting,
  stale = false,
  title = 'Управленческая аналитика EXPIM',
  subtitle,
  onOpenMenu,
  onPeriodChange,
  onAddReceipt,
  onAddSale,
  onReset,
}: AppHeaderProps) {
  const value: [Dayjs, Dayjs] | null =
    period.from && period.to ? [dayjs(period.from), dayjs(period.to)] : null;
  const busy = loading || resetting;
  const mutateDisabled = busy || stale;

  const handleChange = (dates: [Dayjs | null, Dayjs | null] | null) => {
    if (!dates) return;
    const [start, end] = dates;
    if (!start || !end) return;
    onPeriodChange(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'));
  };

  return (
    <Layout.Header className="app-header">
      <div className="app-header__heading">
        {onOpenMenu && (
          <Button
            type="text"
            className="app-header__menu-button"
            aria-label="Открыть меню навигации"
            icon={<MenuIcon />}
            onClick={onOpenMenu}
          />
        )}
        <div className="app-header__titles">
          <Typography.Title level={4} className="app-header__title">
            {title}
          </Typography.Title>
          {subtitle && (
            <Typography.Text className="app-header__subtitle">{subtitle}</Typography.Text>
          )}
        </div>
      </div>
      <Space wrap className="app-header__actions">
        <RangePicker
          className="app-header__range-picker"
          aria-label="Период отчёта"
          format="DD.MM.YYYY"
          value={value}
          presets={PRESETS}
          disabled={busy}
          allowClear={false}
          separator={
            <span className="app-header__range-separator" aria-hidden="true">
              —
            </span>
          }
          onChange={handleChange}
        />
        <Button
          type="primary"
          className="app-header__action-button"
          icon={<PlusIcon />}
          onClick={onAddSale}
          disabled={mutateDisabled}
        >
          Добавить продажу
        </Button>
        <Button
          type="primary"
          className="app-header__action-button"
          icon={<PlusIcon />}
          onClick={onAddReceipt}
          disabled={mutateDisabled}
        >
          Добавить поступление
        </Button>
        <Popconfirm
          title="Сбросить данные к тестовым из ТЗ?"
          okText="Да"
          cancelText="Нет"
          onConfirm={onReset}
          disabled={busy}
        >
          <Button
            danger
            className="app-header__reset-button"
            disabled={busy}
            icon={
              resetting && !loading ? (
                <Spin size="small" aria-hidden="true" />
              ) : (
                <ResetIcon />
              )
            }
          >
            Сбросить данные
          </Button>
        </Popconfirm>
      </Space>
    </Layout.Header>
  );
}
