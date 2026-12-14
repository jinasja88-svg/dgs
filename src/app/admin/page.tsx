import { Suspense } from 'react';
import AdminDashboardClient from '@/components/admin/AdminDashboardClient';
import { ActivityOverview, ActivityOverviewSkeleton } from '@/components/admin/ActivityOverview';
import { loadOverview, requireAdminPage } from '@/lib/admin/activity';

export const metadata = { title: '관리자 대시보드' };

export default async function AdminDashboardPage() {
  await requireAdminPage();
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-text-primary">관리자 대시보드</h1>
      <Suspense fallback={<ActivityOverviewSkeleton />}>
        <Overview />
      </Suspense>
      <AdminDashboardClient />
    </div>
  );
}

async function Overview() {
  return <ActivityOverview o={await loadOverview()} />;
}
