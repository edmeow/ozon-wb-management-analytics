'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Button, Drawer } from 'antd';
import { usePathname } from 'next/navigation';
import { AppFooter } from '@/components/AppFooter';
import { AppHeader } from '@/components/AppHeader';
import { useDashboard } from '@/components/DashboardProvider';
import { ReceiptFormModal } from '@/components/ReceiptFormModal';
import { SaleDetailsDrawer } from '@/components/SaleDetailsDrawer';
import { SaleFormModal } from '@/components/SaleFormModal';
import { Sidebar } from '@/components/Sidebar';

interface RouteMeta {
  title: string;
  subtitle?: string;
}

const MOBILE_NAV_TITLE_ID = 'expim-mobile-navigation-title';

const ROUTE_META: Record<string, RouteMeta> = {
  '/': { title: 'Обзор', subtitle: 'Сводка по бизнесу за выбранный период' },
  '/products': { title: 'Товары' },
  '/marketplaces': { title: 'Маркетплейсы' },
  '/operations': { title: 'Операции' },
  '/stock': { title: 'Остатки' },
};

export function getRouteMeta(pathname: string): RouteMeta {
  return ROUTE_META[pathname] ?? { title: 'Управленческая аналитика' };
}

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname() || '/';
  const meta = getRouteMeta(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dashboard = useDashboard();

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const desktopQuery = window.matchMedia('(min-width: 1024px)');
    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };
    if (desktopQuery.matches) setMobileOpen(false);
    if (typeof desktopQuery.addEventListener === 'function') {
      desktopQuery.addEventListener('change', handleMediaChange);
      return () => desktopQuery.removeEventListener('change', handleMediaChange);
    }
    desktopQuery.addListener(handleMediaChange);
    return () => desktopQuery.removeListener(handleMediaChange);
  }, []);

  return (
    <div className="app-shell">
      <div className="app-shell__sidebar">
        <Sidebar activePath={pathname} />
      </div>

      <Drawer
        size={280}
        placement="left"
        title={<span id={MOBILE_NAV_TITLE_ID}>Навигация EXPIM</span>}
        aria-labelledby={MOBILE_NAV_TITLE_ID}
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        className="app-shell__drawer"
        destroyOnHidden
      >
        <Sidebar activePath={pathname} onNavigate={() => setMobileOpen(false)} />
      </Drawer>

      <div className="app-shell__main">
        <AppHeader
          title={meta.title}
          subtitle={meta.subtitle}
          onOpenMenu={() => setMobileOpen(true)}
          period={dashboard.period}
          loading={dashboard.loading}
          resetting={dashboard.resetting}
          stale={dashboard.viewStale}
          onPeriodChange={dashboard.handlePeriodChange}
          onAddReceipt={() => dashboard.setReceiptOpen(true)}
          onAddSale={() => dashboard.setSaleOpen(true)}
          onReset={() => void dashboard.handleReset()}
        />

        <main className="app-shell__content">
          <div className="app-container">
            {dashboard.error && (
              <Alert
                type="error"
                showIcon
                title="Не удалось загрузить данные"
                description={dashboard.error}
                action={
                  <Button
                    size="small"
                    onClick={dashboard.handleRetry}
                    disabled={dashboard.loading || dashboard.resetting}
                  >
                    Повторить
                  </Button>
                }
                style={{ marginBottom: 16 }}
              />
            )}
            {dashboard.viewStale && (
              <Alert
                type="warning"
                showIcon
                title="Данные могли измениться. Обновите показатели, чтобы продолжить."
                action={
                  <Button
                    size="small"
                    onClick={dashboard.handleRetry}
                    disabled={dashboard.loading || dashboard.resetting}
                  >
                    Повторить
                  </Button>
                }
                style={{ marginBottom: 16 }}
              />
            )}
            {children}
          </div>
        </main>

        <AppFooter />
      </div>

      <SaleDetailsDrawer
        saleId={dashboard.saleDetailsId}
        stale={dashboard.viewStale}
        resetting={dashboard.resetting}
        detailsStore={dashboard.saleDetailsStore}
        onClose={() => dashboard.setSaleDetailsId(null)}
      />
      <ReceiptFormModal
        open={dashboard.receiptOpen}
        products={dashboard.products.items}
        defaultDate={dashboard.defaultDate}
        onCancel={() => dashboard.setReceiptOpen(false)}
        onSuccess={dashboard.handleReceiptSuccess}
      />
      <SaleFormModal
        open={dashboard.saleOpen}
        products={dashboard.products.items}
        defaultDate={dashboard.defaultDate}
        onCancel={() => dashboard.setSaleOpen(false)}
        onSuccess={dashboard.handleSaleSuccess}
      />
    </div>
  );
}
