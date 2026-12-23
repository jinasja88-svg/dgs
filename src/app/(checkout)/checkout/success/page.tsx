'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { clearBuyNow, clearCart } from '@/lib/cart';
import { parseIntlPaymentId } from '@/lib/fulfillment';
import { parseReleasePaymentId } from '@/lib/stock-release';

function SuccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // 데스크톱 플로우: 체크아웃 페이지에서 이미 승인 확인 후 이동 (?orderId=..&confirmed=1)
  // 모바일 리다이렉트 플로우: 포트원이 ?paymentId=..(&code=..&message=..) 로 리다이렉트
  const orderId = searchParams.get('orderId');
  const confirmed = searchParams.get('confirmed') === '1';
  const paymentId = searchParams.get('paymentId');
  const errorCode = searchParams.get('code');
  const errorMessage = searchParams.get('message');
  // 결제가 시작된 곳 (cart | buy-now | resume) — 그에 맞는 것만 비운다
  const source = searchParams.get('source');
  // 국제운송비(견적) 추가 결제: paymentId 가 주문번호-INTL 이거나, 주문 상세에서 확인을 마치고 ?kind=intl 로 들어온다
  const intlOrderNumber = paymentId ? parseIntlPaymentId(paymentId) : null;
  // 보관 재고 출고분 운송비 결제 (주문번호-REL{순번}) 도 같은 완료 화면을 쓴다
  const releaseOrderNumber = paymentId ? parseReleasePaymentId(paymentId)?.orderNumber ?? null : null;
  const isIntl =
    !!intlOrderNumber || !!releaseOrderNumber || searchParams.get('kind') === 'intl' || source === 'intl' || source === 'release';
  // 결제 정보 없이 이 주소만 열면 '결제 완료'를 보여주지 않는다
  const hasPaymentContext = !!paymentId || !!errorCode || (confirmed && !!orderId);

  const [state, setState] = useState<'confirming' | 'done'>(confirmed && orderId ? 'done' : 'confirming');
  const [orderNumber, setOrderNumber] = useState<string | null>(orderId);
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    if (!hasPaymentContext) {
      router.replace('/sourcing-orders');
      return;
    }

    const failOrder = intlOrderNumber || releaseOrderNumber || paymentId;
    const failUrl = (message: string) =>
      `/checkout/fail?${failOrder ? `order=${encodeURIComponent(failOrder)}&` : ''}${isIntl ? 'kind=intl&' : ''}message=${encodeURIComponent(message)}`;

    // 리다이렉트 결제 실패·취소 → fail 페이지로 (PG 원문 메시지 대신 안내 문구)
    if (errorCode) {
      router.replace(failUrl(errorMessage && /취소|cancel/i.test(errorMessage) ? '결제를 취소하셨습니다.' : '결제가 완료되지 않았습니다.'));
      return;
    }

    // 리다이렉트 결제 성공 → 서버 승인 확인
    if (paymentId && !confirmed) {
      fetch('/api/checkout/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId }),
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            router.replace(failUrl(data.error || '결제 확인에 실패했습니다.'));
            return;
          }
          if (source === 'buy-now') clearBuyNow();
          else if (source !== 'resume' && !isIntl) clearCart();
          setOrderNumber(data.orderNumber || paymentId);
          setState('done');
        })
        .catch(() => {
          router.replace(failUrl('결제 확인 중 네트워크 오류가 발생했습니다. 주문 내역에서 결제 상태를 확인해주세요.'));
        });
    }
  }, [paymentId, confirmed, errorCode, errorMessage, router, source, hasPaymentContext, intlOrderNumber, releaseOrderNumber, isIntl]);

  if (state === 'confirming' || !hasPaymentContext) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <Loader2 className="w-12 h-12 text-primary mx-auto mb-6 animate-spin" />
        <h1 className="text-lg font-semibold text-ink mb-2">결제 확인 중...</h1>
        <p className="text-sm text-muted">잠시만 기다려주세요. 창을 닫지 마세요.</p>
      </div>
    );
  }

  if (releaseOrderNumber || searchParams.get('kind') === 'release' || source === 'release') {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <CheckCircle2 className="w-16 h-16 text-success mx-auto mb-6" />
        <h1 className="text-2xl font-bold text-ink mb-2">출고비 결제 완료</h1>
        <p className="text-muted mb-2">결제를 확인했습니다. 신청하신 수량을 포장해 출고합니다.</p>
        {orderNumber && <p className="text-sm text-muted mb-6">주문번호: {orderNumber}</p>}
        <p className="text-left text-sm text-body bg-surface-soft rounded-[var(--radius-md)] p-4 mb-8 leading-relaxed">
          출고되면 운송장 번호를 주문 상세의 “보관 재고 · 출고 신청”에서 볼 수 있고, 알림도 보내 드립니다. 남은 수량은 같은 화면에서 다시 신청할 수 있습니다.
        </p>
        <Link
          href={orderNumber ? `/sourcing-orders/${orderNumber}` : '/sourcing-orders'}
          className="inline-block px-6 py-3 bg-primary text-white rounded-[var(--radius-md)] font-medium hover:opacity-90 transition-opacity"
        >
          주문으로 돌아가기
        </Link>
      </div>
    );
  }

  if (isIntl) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <CheckCircle2 className="w-16 h-16 text-success mx-auto mb-6" />
        <h1 className="text-2xl font-bold text-ink mb-2">국제운송비 결제 완료</h1>
        <p className="text-muted mb-2">결제를 확인했습니다. 이제 상품을 포장해 한국으로 보냅니다.</p>
        {orderNumber && <p className="text-sm text-muted mb-6">주문번호: {orderNumber}</p>}
        <ol className="text-left text-sm text-body bg-surface-soft rounded-[var(--radius-md)] p-4 mb-8 space-y-2">
          <li><span className="font-semibold text-ink">1. 포장·출고</span> — 중국 물류센터에서 포장해 출고합니다.</li>
          <li><span className="font-semibold text-ink">2. 국제 운송·통관</span> — 해운은 출고 후 7~15일, 항공은 2~5일 정도 걸립니다.</li>
          <li><span className="font-semibold text-ink">3. 국내 배송</span> — 통관을 마치면 운송장 번호를 주문 내역에서 볼 수 있습니다.</li>
        </ol>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href={orderNumber ? `/sourcing-orders/${orderNumber}` : '/sourcing-orders'}
            className="px-6 py-3 bg-primary text-white rounded-[var(--radius-md)] font-medium hover:opacity-90 transition-opacity"
          >
            주문 진행 상황 보기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-20 text-center">
      <CheckCircle2 className="w-16 h-16 text-success mx-auto mb-6" />
      <h1 className="text-2xl font-bold text-ink mb-2">결제 완료!</h1>
      <p className="text-muted mb-2">주문이 성공적으로 처리되었습니다.</p>
      {orderNumber && <p className="text-sm text-muted mb-6">주문번호: {orderNumber}</p>}
      <ol className="text-left text-sm text-body bg-surface-soft rounded-[var(--radius-md)] p-4 mb-8 space-y-2">
        <li><span className="font-semibold text-ink">1. 1688 구매 진행</span> — 담당자가 판매자에게 주문하고 재고를 확인합니다.</li>
        <li><span className="font-semibold text-ink">2. 국제운송비 견적·결제</span> — 중국 물류센터에서 무게·부피를 확인한 뒤 주문 내역에 견적을 올려 드립니다. 결제하시면 출고됩니다.</li>
        <li><span className="font-semibold text-ink">3. 배송</span> — 통관 후 국내 배송이 시작되면 운송장 번호를 주문 내역에서 볼 수 있습니다.</li>
      </ol>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link
          href="/sourcing-orders"
          className="px-6 py-3 bg-primary text-white rounded-[var(--radius-md)] font-medium hover:opacity-90 transition-opacity"
        >
          주문 내역 보기
        </Link>
        <Link
          href="/shop"
          className="px-6 py-3 border border-hairline rounded-[var(--radius-md)] font-medium text-muted hover:bg-surface-soft transition-colors"
        >
          계속 쇼핑하기
        </Link>
      </div>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense>
      <SuccessContent />
    </Suspense>
  );
}
