import { DashboardClient } from '@/components/DashboardClient';
import {
  getDashboard,
  getMarketplacesReport,
  getProductsReport,
  getReceipts,
  getSales,
  getStock,
} from '@/lib/accounting';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const db = getDb();
  const dashboard = getDashboard(db);
  const from = dashboard.period.from ?? undefined;
  const to = dashboard.period.to ?? undefined;

  const products = getProductsReport(db, from, to);
  const marketplaces = getMarketplacesReport(db, from, to);
  const receipts = getReceipts(db, from, to);
  const sales = getSales(db, from, to);
  const stock = getStock(db, to);

  return (
    <DashboardClient
      initialData={{ dashboard, products, marketplaces, receipts, sales, stock }}
    />
  );
}
