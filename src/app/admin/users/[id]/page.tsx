'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Skeleton from '@/components/ui/Skeleton';
import SupportHistoryView from '@/components/SupportHistoryView';
import { formatDate } from '@/lib/utils';
import type { SupportHistory } from '@/lib/support-history';

type Response = SupportHistory & {
  profile: { id: string; email: string | null; name: string | null; created_at: string };
};

export default function AdminUserSupportHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, isLoading, error } = useQuery<Response>({
    queryKey: ['admin-support-history', id],
    queryFn: async () => {
      const res = await fetch(`/api/admin/users/${id}/support-history`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || '이력을 불러오지 못했습니다');
      return body;
    },
  });

  return (
    <div className="max-w-3xl">
      <Link href="/admin/users" className="inline-flex items-center gap-1 text-sm text-text-secondary hover:text-text-primary mb-4">
        <ArrowLeft className="w-4 h-4" /> 사용자 목록
      </Link>
      <h1 className="text-2xl font-bold text-text-primary">상담·문의 이력</h1>
      {data && (
        <p className="text-sm text-text-secondary mt-1 mb-6">
          {data.profile.name || '이름 없음'} · {data.profile.email || '-'} · 가입 {formatDate(data.profile.created_at)}
        </p>
      )}

      {isLoading ? (
        <div className="space-y-3 mt-6">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : error || !data ? (
        <p className="text-center text-sm text-error py-16">{error instanceof Error ? error.message : '이력을 불러오지 못했습니다'}</p>
      ) : (
        <div className="bg-white rounded-[var(--radius-lg)] shadow-card p-4 sm:p-6">
          <SupportHistoryView data={data} mode="admin" />
        </div>
      )}
    </div>
  );
}
