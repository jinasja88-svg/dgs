'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { MessageSquare } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import Breadcrumb from '@/components/ui/Breadcrumb';
import Skeleton from '@/components/ui/Skeleton';
import { formatDate, getCSInquiryCategoryLabel } from '@/lib/utils';
import type { CSInquiry } from '@/types';

const BREADCRUMB = [
  { label: '마이페이지', href: '/mypage' },
  { label: '1:1 문의' },
];

export default function InquiriesPage() {
  const { data, isLoading, isError } = useQuery<CSInquiry[]>({
    queryKey: ['my-inquiries'],
    queryFn: async () => {
      const r = await fetch('/api/cs/inquiries');
      if (!r.ok) throw new Error('문의 내역을 불러오지 못했습니다');
      return r.json();
    },
  });
  const inquiries = Array.isArray(data) ? data : [];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb items={BREADCRUMB} />

      <div className="flex items-center justify-between gap-3 mt-6 mb-8">
        <h1 className="text-2xl font-bold text-text-primary">1:1 문의</h1>
        <Link href="/mypage/inquiries/new" className="inline-flex items-center justify-center flex-shrink-0 px-4 sm:px-5 min-h-11 text-sm sm:text-[15px] font-medium leading-[1.25] bg-primary text-on-primary hover:bg-primary-active rounded-[var(--radius-sm)] transition-colors">
          문의하기
        </Link>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm text-error text-center py-16">문의 내역을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
      ) : !inquiries.length ? (
        <div className="text-center py-16">
          <MessageSquare className="w-12 h-12 text-muted-soft mx-auto mb-4" aria-hidden="true" />
          <p className="text-text-primary font-medium mb-1">문의 내역이 없습니다</p>
          <p className="text-sm text-text-tertiary">궁금한 점이 있으면 오른쪽 위 &lsquo;문의하기&rsquo;로 남겨 주세요.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {inquiries.map((inquiry) => (
            <Link
              key={inquiry.id}
              href={`/mypage/inquiries/${inquiry.id}`}
              className="block"
            >
              <div className="bg-white border border-border rounded-[var(--radius-lg)] p-4 sm:p-5 hover:border-ink transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-text-tertiary mb-1">
                      {getCSInquiryCategoryLabel(inquiry.category)}
                    </p>
                    <p className="font-medium text-text-primary truncate">
                      {inquiry.title}
                    </p>
                    <p className="text-xs text-text-tertiary mt-1">
                      {formatDate(inquiry.created_at)}
                    </p>
                    {inquiry.status === 'answered' && (
                      <p className="text-xs text-success-60 font-medium mt-2">
                        답변이 완료되었습니다
                      </p>
                    )}
                  </div>
                  <Badge status={inquiry.status} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
