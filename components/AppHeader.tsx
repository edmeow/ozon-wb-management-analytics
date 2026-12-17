'use client';

import { DatePicker, Layout, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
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
  onPeriodChange: (from: string, to: string) => void;
}

export function AppHeader({ period, loading, onPeriodChange }: AppHeaderProps) {
  const value: [Dayjs, Dayjs] | null =
    period.from && period.to ? [dayjs(period.from), dayjs(period.to)] : null;

  const handleChange = (dates: [Dayjs | null, Dayjs | null] | null) => {
    if (!dates) return;
    const [start, end] = dates;
    if (!start || !end) return;
    onPeriodChange(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'));
  };

  return (
    <Layout.Header className="app-header">
      <Typography.Title level={4} className="app-header__title">
        Управленческая аналитика EXPIM
      </Typography.Title>
      <RangePicker
        aria-label="Период отчёта"
        format="DD.MM.YYYY"
        value={value}
        presets={PRESETS}
        disabled={loading}
        allowClear={false}
        onChange={handleChange}
      />
    </Layout.Header>
  );
}
