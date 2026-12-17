import { DashboardClient } from '@/components/DashboardClient';
import { getDashboardSnapshot } from '@/lib/accounting';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const initialData = getDashboardSnapshot(getDb());
  return <DashboardClient initialData={initialData} />;
}
