'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Package } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import Skeleton from '@/components/ui/Skeleton';
import { formatPrice, formatDate, getSourcingStatusLabel } from '@/lib/utils';
import { getProgressLabel, isIntlPaymentDue } from '@/lib/fulfillment';
import OrderItemImage from '@/components/sourcing/OrderItemImage';
import type { SourcingOrder } from '@/types';

export default function SourcingOrdersPage() {
  const { data: orders, isLoading, isError, refetch, isFetching } = useQuery<SourcingOrder[]>({
    queryKey: ['sourcing-orders'],
    queryFn: async () => {
      const r = await fetch('/api/sourcing/orders');
      // 조회 실패를 "주문 없음"으로 보여주지 않도록 구분한다
      if (!r.ok) throw new Error('orders load failed');
      const data = await r.json();
      return Array.isArray(data) ? data : [];
    },
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary">주문 내역</h1>
        <p className="text-sm text-text-tertiary mt-1">진행 단계와 결제 상태를 확인하세요</p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : isError ? (
        <div className="text-center py-20" role="alert">
          <Package className="w-12 h-12 text-text-tertiary mx-auto mb-4" />
          <p className="text-text-secondary mb-4">주문 내역을 불러오지 못했습니다.</p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center px-6 py-3 border border-border rounded-[var(--radius-md)] font-medium text-text-primary hover:bg-surface transition-colors disabled:opacity-50"
          >
            {isFetching ? '불러오는 중…' : '다시 시도'}
          </button>
        </div>
      ) : !orders?.length ? (
        <div className="text-center py-20">
          <Package className="w-12 h-12 text-text-tertiary mx-auto mb-4" />
          <p className="text-text-tertiary mb-4">아직 소싱 주문이 없습니다.</p>
          <Link
            href="/shop"
            className="inline-flex items-center px-6 py-3 bg-primary text-white rounded-[var(--radius-md)] font-medium hover:bg-primary-60 transition-colors"
          >
            소싱하러 가기
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Link
              key={order.id}
              href={`/sourcing-orders/${order.id}`}
              className="block bg-white border border-border rounded-[var(--radius-lg)] p-5 hover:shadow-card-hover transition-shadow"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-medium text-text-primary whitespace-nowrap">{order.order_number}</span>
                  <Badge status={order.status} />
                </div>
                <span className="text-xs text-text-tertiary whitespace-nowrap">{formatDate(order.created_at)}</span>
              </div>
              <div className="flex items-center gap-3">
                <OrderItemImage src={order.items[0]?.image} className="w-12 h-12" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-text-primary truncate">
                    {order.items[0]?.title}
                    {order.items.length > 1 && ` 외 ${order.items.length - 1}건`}
                  </p>
                  <p className="text-xs text-text-tertiary">
                    수량: {order.items.reduce((sum, item) => sum + item.quantity, 0).toLocaleString('ko-KR')}개
                    {(order.status === 'purchasing' || order.status === 'shipping') && order.fulfillment_stage && (
                      <span className="text-text-secondary"> · {getProgressLabel(order, getSourcingStatusLabel)}</span>
                    )}
                  </p>
                </div>
                <p className="flex-shrink-0 text-sm font-bold text-text-primary">
                  {formatPrice(order.total_krw + order.service_fee + order.shipping_fee)}
                </p>
              </div>
              {order.status === 'pending' && (
                <p className="text-xs font-medium text-primary-active mt-2 text-right">결제 대기 · 눌러서 결제</p>
              )}
              {isIntlPaymentDue(order) && (
                <p className="text-xs font-medium text-primary-active mt-2 text-right">국제운송비 {formatPrice(order.intl_shipping_fee!)} 결제 대기 · 눌러서 결제</p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
