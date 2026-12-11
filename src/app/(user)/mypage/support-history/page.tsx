'use client';

import { useQuery } from '@tanstack/react-query';
import Breadcrumb from '@/components/ui/Breadcrumb';
import Skeleton from '@/components/ui/Skeleton';
import SupportHistoryView from '@/components/SupportHistoryView';
import type { SupportHistory } from '@/lib/support-history';

const BREADCRUMB = [
  { label: '마이페이지', href: '/mypage' },
  { label: '상담·문의 내역' },
];

export default function SupportHistoryPage() {
  const { data, isLoading, isError } = useQuery<SupportHistory>({
    queryKey: ['my-support-history'],
    queryFn: async () => {
      const res = await fetch('/api/cs/history', { cache: 'no-store' });
      if (!res.ok) throw new Error('이력을 불러오지 못했습니다');
      return res.json();
    },
  });

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb items={BREADCRUMB} />
      <h1 className="text-2xl font-bold text-text-primary mt-6">상담·문의 내역</h1>
      <p className="text-sm text-text-secondary mt-1 mb-6">채팅 상담, 1:1 문의, 반품·교환 신청을 한곳에서 볼 수 있어요.</p>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : isError || !data ? (
        <p className="text-center text-sm text-error py-16">이력을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
      ) : (
        <SupportHistoryView data={data} mode="user" />
      )}
    </div>
  );
}
