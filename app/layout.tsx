import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { App, ConfigProvider } from 'antd';
import ruRU from 'antd/locale/ru_RU';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { EXPIM_THEME } from '@/lib/theme';
import './globals.css';

dayjs.locale('ru');

export const metadata: Metadata = {
  title: 'Управленческая аналитика EXPIM',
  description:
    'EXPIM — управленческая аналитика продаж на Ozon и Wildberries: выручка, расходы, прибыль, маржинальность, FIFO-себестоимость и остатки.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <AntdRegistry>
          <ConfigProvider locale={ruRU} theme={EXPIM_THEME}>
            <App>{children}</App>
          </ConfigProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
