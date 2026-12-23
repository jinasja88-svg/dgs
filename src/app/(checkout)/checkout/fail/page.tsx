'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { XCircle } from 'lucide-react';

function FailContent() {
  const searchParams = useSearchParams();
  const message = searchParams.get('message') || '결제 처리 중 오류가 발생했습니다.';
  // 주문은 결제 대기 상태로 남아 있으므로, 새 주문을 만들지 않고 그 주문에서 결제를 이어간다
  const order = searchParams.get('order');
  const hasOrder = !!order && /^[\w-]{4,64}$/.test(order);
  const isIntl = searchParams.get('kind') === 'intl';

  return (
    <div className="max-w-lg mx-auto px-4 py-20 text-center">
      <XCircle className="w-16 h-16 text-danger mx-auto mb-6" />
      <h1 className="text-2xl font-bold text-text-primary mb-2">결제가 완료되지 않았습니다</h1>
      <p className="text-text-secondary mb-2">{message}</p>
      <p className="text-sm text-text-tertiary mb-8">
        {isIntl
          ? '국제운송비가 결제되지 않았습니다. 주문 상세에서 다시 결제할 수 있습니다.'
          : hasOrder
          ? '주문은 결제 대기 상태로 저장되어 있습니다. 입력하신 정보 그대로 다시 결제할 수 있습니다.'
          : '주문 내역에서 결제 대기 중인 주문을 확인하고 다시 결제할 수 있습니다.'}
      </p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link
          href={hasOrder ? `/sourcing-orders/${order}` : '/sourcing-orders'}
          className="px-6 py-3 bg-primary text-white rounded-[var(--radius-md)] font-medium hover:bg-primary-60 transition-colors"
        >
          {hasOrder ? '다시 결제하기' : '주문 내역 보기'}
        </Link>
        <Link
          href="/contact"
          className="px-6 py-3 border border-border rounded-[var(--radius-md)] font-medium text-text-secondary hover:bg-surface-soft transition-colors"
        >
          문의하기
        </Link>
      </div>
    </div>
  );
}

export default function CheckoutFailPage() {
  return (
    <Suspense>
      <FailContent />
    </Suspense>
  );
}
