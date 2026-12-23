'use client';

import { useQuery } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import Breadcrumb from '@/components/ui/Breadcrumb';
import Skeleton from '@/components/ui/Skeleton';
import Link from 'next/link';
import { formatPrice, formatDate } from '@/lib/utils';
import type { Order } from '@/types';

export default function OrdersPage() {
  const { data, isLoading, isError } = useQuery<Order[]>({
    queryKey: ['orders'],
    queryFn: async () => {
      const r = await fetch('/api/orders');
      if (!r.ok) throw new Error('주문 내역을 불러오지 못했습니다');
      return r.json();
    },
  });
  const orders = Array.isArray(data) ? data : [];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb items={[{ label: '마이페이지', href: '/mypage' }, { label: '주문 내역' }]} />

      <h1 className="text-2xl font-bold text-text-primary mt-6 mb-8">주문 내역</h1>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm text-error text-center py-16">주문 내역을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
      ) : !orders.length ? (
        <div className="text-center py-16">
          <Package className="w-12 h-12 text-muted-soft mx-auto mb-4" aria-hidden="true" />
          <p className="text-text-tertiary mb-5">주문 내역이 없습니다.</p>
          <Link
            href="/sourcing-orders"
            className="inline-flex items-center justify-center min-h-11 px-5 text-sm font-medium bg-canvas text-ink border border-ink hover:bg-surface-soft rounded-[var(--radius-sm)]"
          >
            소싱 주문 목록 보기
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-border rounded-[var(--radius-md)] p-5"
            >
              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="text-sm font-medium truncate">{order.order_number}</span>
                <Badge status={order.status} />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-tertiary">{formatDate(order.created_at)}</span>
                <span className="font-bold">{formatPrice(order.total_amount)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
