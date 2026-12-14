'use client';

import { useQuery } from '@tanstack/react-query';
import Skeleton from '@/components/ui/Skeleton';
import SupportHistoryView from '@/components/SupportHistoryView';
import type { SupportHistory } from '@/lib/support-history';

/** 회원 상세 아래쪽: 채팅 상담·1:1 문의·반품 이력 (/api/admin/users/[id]/support-history) */
export default function UserSupportHistory({ userId }: { userId: string }) {
  const { data, isLoading, error } = useQuery<SupportHistory>({
    queryKey: ['admin-support-history', userId],
    queryFn: async () => {
      const res = await fetch(`/api/admin/users/${userId}/support-history`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || '이력을 불러오지 못했습니다');
      return body;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    );
  }
  if (error || !data) {
    return <p className="py-10 text-center text-sm text-error">{error instanceof Error ? error.message : '이력을 불러오지 못했습니다'}</p>;
  }
  return <SupportHistoryView data={data} mode="admin" />;
}
