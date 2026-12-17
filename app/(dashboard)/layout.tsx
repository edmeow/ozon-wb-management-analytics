import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { DashboardProvider } from '@/components/DashboardProvider';
import { getDashboardSnapshot } from '@/lib/accounting';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const initialData = getDashboardSnapshot(getDb());
  return (
    <DashboardProvider initialData={initialData}>
      <AppShell>{children}</AppShell>
    </DashboardProvider>
  );
}
