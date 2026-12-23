'use client';

import { use, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Copy, CreditCard, ExternalLink, RotateCcw, Wallet, Star } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import Badge from '@/components/ui/Badge';
import Breadcrumb from '@/components/ui/Breadcrumb';
import Skeleton from '@/components/ui/Skeleton';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { formatPrice, formatDate } from '@/lib/utils';
import OrderItemImage from '@/components/sourcing/OrderItemImage';
import OrderProgress from '@/components/sourcing/OrderProgress';
import StockReleasePanel from '@/components/sourcing/StockReleasePanel';
import { addToCart } from '@/lib/cart';
import {
  DOMESTIC_CARRIERS,
  INTL_QUOTE_PAYMENT_DAYS,
  getDomesticCarrier,
  VOLUME_SURCHARGE_FREE,
  intlPaymentDeadline,
  intlPaymentId,
  isIntlPaymentDue,
} from '@/lib/fulfillment';
import { payForOrder, getOrderAmount, getOrderName, type PayMethod } from '@/lib/checkout-payment';
import { createClient } from '@/lib/supabase';
import type { SourcingOrder, SourcingReview } from '@/types';
import { ORDERS_PAUSED, ORDERS_PAUSED_MESSAGE } from '@/lib/ordering';

export default function SourcingOrderDetailPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const [payMethod, setPayMethod] = useState<PayMethod>('CARD');
  const [paying, setPaying] = useState(false);

  // orderId 자리에는 주문 id 또는 주문번호가 올 수 있다 (결제 실패 화면에서는 주문번호로 들어온다)
  const { data: order, isLoading, isError, refetch } = useQuery<SourcingOrder | null>({
    queryKey: ['sourcing-order', orderId],
    queryFn: async () => {
      const r = await fetch(`/api/sourcing/orders/${orderId}`);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('order load failed');
      return r.json();
    },
  });

  const { data: existingReview } = useQuery<SourcingReview | null>({
    queryKey: ['sourcing-review', orderId],
    queryFn: async () => {
      const r = await fetch(`/api/sourcing/reviews?order_id=${order!.id}`);
      const data = await r.json();
      return Array.isArray(data) && data.length > 0 ? data[0] : null;
    },
    enabled: !!order && order.status === 'delivered',
  });

  const handleReviewSubmit = async () => {
    if (reviewRating === 0) { toast.error('별점을 선택해주세요'); return; }
    setIsSubmittingReview(true);
    try {
      const res = await fetch('/api/sourcing/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: order!.id, rating: reviewRating, comment: reviewComment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '리뷰 저장 실패');
      toast.success('리뷰가 등록되었습니다!');
      queryClient.invalidateQueries({ queryKey: ['sourcing-review', orderId] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '오류가 발생했습니다');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const res = await fetch(`/api/sourcing/orders/${order!.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '주문을 취소하지 못했습니다.');
      }
      await queryClient.invalidateQueries({ queryKey: ['sourcing-order', orderId] });
      await queryClient.invalidateQueries({ queryKey: ['sourcing-orders'] });
      setShowCancelModal(false);
      toast.success('주문을 취소했습니다.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '주문을 취소하지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setCancelling(false);
    }
  };

  // 결제 대기 주문을 저장된 정보 그대로 다시 결제한다 (새 주문을 만들지 않는다)
  const handlePay = async () => {
    if (ORDERS_PAUSED) return;
    if (!order) return;
    setPaying(true);
    try {
      const { data } = await createClient().auth.getUser();
      const result = await payForOrder(
        { order_number: order.order_number, amount: getOrderAmount(order), orderName: getOrderName(order.items) },
        {
          payMethod,
          source: 'resume',
          customer: {
            fullName: order.shipping_address?.name,
            phoneNumber: order.shipping_address?.phone,
            email: data.user?.email || undefined,
          },
        }
      );
      if (result.status === 'paid') {
        router.push(`/checkout/success?orderId=${order.order_number}&confirmed=1`);
        return;
      }
      toast.error(result.message);
      if (result.status === 'unconfirmed') refetch();
    } catch (e) {
      console.error('[order] payment error:', e);
      toast.error('결제 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setPaying(false);
    }
  };

  // 국제운송비(견적) 추가 결제 — 주문 접수 중단과 무관하게, 이미 진행 중인 주문은 결제할 수 있다
  const handleIntlPay = async () => {
    if (!order || !isIntlPaymentDue(order)) return;
    setPaying(true);
    try {
      const { data } = await createClient().auth.getUser();
      const result = await payForOrder(
        {
          order_number: order.order_number,
          paymentId: intlPaymentId(order.order_number),
          amount: order.intl_shipping_fee!,
          orderName: `국제운송비 (${order.order_number})`.slice(0, 100),
        },
        {
          payMethod,
          source: 'intl',
          customer: {
            fullName: order.shipping_address?.name,
            phoneNumber: order.shipping_address?.phone,
            email: data.user?.email || undefined,
          },
        }
      );
      if (result.status === 'paid') {
        router.push(`/checkout/success?orderId=${order.order_number}&confirmed=1&kind=intl`);
        return;
      }
      toast.error(result.message);
      if (result.status === 'unconfirmed') refetch();
    } catch (e) {
      console.error('[order] intl payment error:', e);
      toast.error('결제 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setPaying(false);
    }
  };

  // 같은 상품·옵션·수량을 장바구니에 다시 담는다 (가격은 주문할 때 현재 가격으로 다시 확인된다)
  const handleReorder = () => {
    if (!order) return;
    let added = 0;
    for (const item of order.items) {
      const result = addToCart({
        product_id: item.product_id,
        title: item.title,
        image: item.image,
        sku_id: item.sku_id,
        sku_name: item.sku_name,
        quantity: item.quantity,
        price_cny: item.price_cny,
        price_krw: item.price_krw,
      });
      if (result.success) added += 1;
    }
    if (added === 0) {
      toast.error('장바구니가 가득 차 담지 못했습니다. 장바구니를 정리한 뒤 다시 시도해주세요.');
      return;
    }
    toast.success(added < order.items.length ? `${added}개 상품을 담았습니다. 나머지는 장바구니가 가득 차 담지 못했습니다.` : '장바구니에 담았습니다.');
    router.push('/cart');
  };

  const copyTracking = async () => {
    try {
      await navigator.clipboard.writeText(order?.tracking_number || '');
      toast.success('운송장 번호를 복사했습니다.');
    } catch {
      toast.error('복사하지 못했습니다. 번호를 길게 눌러 복사해주세요.');
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-20" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center" role="alert">
        <p className="text-text-secondary mb-4">주문 정보를 불러오지 못했습니다.</p>
        <Button variant="secondary" onClick={() => refetch()}>다시 시도</Button>
      </div>
    );
  }

  if (!order || 'error' in order) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <p className="text-text-tertiary mb-4">주문을 찾을 수 없습니다.</p>
        <Link href="/sourcing-orders" className="text-primary hover:underline">돌아가기</Link>
      </div>
    );
  }

  const intlDue = isIntlPaymentDue(order);
  const intlDeadline = intlPaymentDeadline(order);
  const carrierInfo = DOMESTIC_CARRIERS[getDomesticCarrier(order.domestic_carrier)];
  // 중국 물류센터 보관 주문은 주문 단위 국제운송비 견적이 없고, 출고 신청마다 견적한다
  const cnStock = !!order.stock_hold && order.stock_location !== 'kr';
  const hasIntlQuote = typeof order.intl_shipping_fee === 'number' && order.intl_shipping_fee > 0;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb
        items={[
          { label: '홈', href: '/' },
          { label: '소싱 주문', href: '/sourcing-orders' },
          { label: order.order_number },
        ]}
      />

      <Link href="/sourcing-orders" className="inline-flex items-center gap-1 text-sm text-text-tertiary hover:text-primary mt-2 mb-4 py-2 transition-colors">
        <ArrowLeft className="w-4 h-4" /> 목록으로
      </Link>

      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold">{order.order_number}</h1>
        <Badge status={order.status} />
      </div>

      {/* Timeline */}
      <div className="bg-white border border-border rounded-[var(--radius-lg)] p-6 mb-6">
        <h2 className="text-sm font-semibold mb-4">주문 상태</h2>
        <OrderProgress order={order} />
        {intlDue && (
          <div className="mt-4 p-4 border border-primary/30 bg-primary-5 rounded-[var(--radius-md)]">
            <p className="text-sm font-semibold text-text-primary">국제운송비를 결제해 주세요</p>
            <p className="text-xs text-text-secondary mt-1 leading-relaxed">
              중국 물류센터에서 상품의 무게·부피를 확인했습니다. 결제하시면 포장해 한국으로 출고합니다.
            </p>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">국제운송 · 통관비</dt>
                <dd className="font-bold text-primary-active">{formatPrice(order.intl_shipping_fee!)}</dd>
              </div>
              {typeof order.weight_kg === 'number' && order.weight_kg > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-text-secondary">측정 무게</dt>
                  <dd>{order.weight_kg.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}kg</dd>
                </div>
              )}
              {intlDeadline && (
                <div className="flex justify-between gap-3">
                  <dt className="text-text-secondary">결제 기한</dt>
                  <dd>{formatDate(intlDeadline.toISOString())}까지</dd>
                </div>
              )}
            </dl>
            <div className="grid grid-cols-2 gap-2 mt-3 mb-3">
              {([['CARD', '카드결제', CreditCard], ['EASY_PAY', '간편결제', Wallet]] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={payMethod === value}
                  onClick={() => setPayMethod(value)}
                  className={`flex items-center justify-center gap-1.5 min-h-11 border rounded-[var(--radius-sm)] text-sm font-medium bg-white transition-colors ${
                    payMethod === value ? 'border-ink text-ink' : 'border-border text-text-secondary hover:border-ink'
                  }`}
                >
                  <Icon className="w-4 h-4" /> {label}
                </button>
              ))}
            </div>
            <Button className="w-full" size="lg" onClick={handleIntlPay} isLoading={paying}>
              {formatPrice(order.intl_shipping_fee!)} 결제하기
            </Button>
            <p className="text-xs text-text-tertiary mt-2 leading-relaxed">
              견적 안내 후 {INTL_QUOTE_PAYMENT_DAYS}일 안에 결제되지 않으면 물류센터 보관 기한이 끝나 상품이 폐기될 수 있습니다. 금액이 궁금하시면 결제 전에 1:1 상담으로 문의해 주세요.
            </p>
          </div>
        )}
        {order.customer_notice && order.status !== 'cancelled' && order.status !== 'delivered' && (
          <div className="mt-4 p-4 rounded-[var(--radius-md)] bg-warning-5 text-sm" role="status">
            <p className="font-semibold text-ink">확인이 필요합니다</p>
            <p className="text-text-secondary mt-1 whitespace-pre-line leading-relaxed">{order.customer_notice}</p>
            <p className="text-xs text-text-tertiary mt-2">
              {order.customer_notice_at ? `${formatDate(order.customer_notice_at)} 안내 · ` : ''}화면 오른쪽 아래 상담 버튼으로 답해 주세요.
            </p>
          </div>
        )}
        {order.inspection_result && (
          <div className="mt-4 p-3 bg-surface-soft rounded-[var(--radius-md)] text-sm">
            <span className="text-text-tertiary">검수 결과 </span>
            <span className={`font-medium ${order.inspection_result === 'issue' ? 'text-danger' : 'text-text-primary'}`}>
              {order.inspection_result === 'ok' ? '이상 없음' : '확인이 필요한 사항이 있습니다'}
            </span>
            {order.inspection_note && <p className="text-xs text-text-secondary mt-1 whitespace-pre-line leading-relaxed">{order.inspection_note}</p>}
          </div>
        )}
        {order.tracking_number && (
          <div className="mt-4 p-3 bg-surface-soft rounded-[var(--radius-md)] text-sm flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-text-tertiary">{carrierInfo.label} 운송장 </span>
              <span className="font-medium break-all select-all">{order.tracking_number}</span>
            </div>
            <div className="flex-shrink-0 flex items-center gap-2">
              <button
                type="button"
                onClick={copyTracking}
                className="inline-flex items-center gap-1 min-h-11 px-3 rounded-[var(--radius-sm)] border border-border text-xs font-medium text-text-primary hover:bg-white transition-colors"
              >
                <Copy className="w-3.5 h-3.5" /> 복사
              </button>
{carrierInfo.trackingUrl && (
                <a
                  href={carrierInfo.trackingUrl(order.tracking_number.replace(/\D/g, ''))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-11 px-3 rounded-[var(--radius-sm)] border border-border text-xs font-medium text-text-primary hover:bg-white transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> 배송 조회
                </a>
              )}
            </div>
          </div>
        )}
        {order.tracking_number && carrierInfo.cod && (
          <p className="mt-2 text-xs text-text-secondary leading-relaxed">
            크기나 무게 때문에 {carrierInfo.label}로 배송됩니다. 이 택배사는 받으실 때 배송비를 내는 착불로 진행되며, 배송 전에 기사님이 문자로 안내합니다. 운송장 번호로 택배사 홈페이지에서 조회할 수 있습니다.
          </p>
        )}
        {order.status === 'pending' && (
          <div className="mt-4 pt-4 border-t border-border-light">
            <p className="text-sm font-semibold text-text-primary mb-1">결제가 완료되지 않은 주문입니다</p>
            <p className="text-xs text-text-secondary mb-3">저장된 배송지·사업자 정보 그대로 결제를 이어갈 수 있습니다.</p>
            <div className="grid grid-cols-2 gap-2 mb-3">
              {([['CARD', '카드결제', CreditCard], ['EASY_PAY', '간편결제', Wallet]] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={payMethod === value}
                  onClick={() => setPayMethod(value)}
                  className={`flex items-center justify-center gap-1.5 min-h-11 border rounded-[var(--radius-sm)] text-sm font-medium transition-colors ${
                    payMethod === value ? 'border-ink bg-surface-soft text-ink' : 'border-border text-text-secondary hover:border-ink'
                  }`}
                >
                  <Icon className="w-4 h-4" /> {label}
                </button>
              ))}
            </div>
            {ORDERS_PAUSED && (
              <p className="text-xs text-text-secondary mb-2 leading-relaxed">{ORDERS_PAUSED_MESSAGE}</p>
            )}
            <Button className="w-full" size="lg" onClick={handlePay} isLoading={paying} disabled={ORDERS_PAUSED}>
              {ORDERS_PAUSED ? '주문 준비 중' : `${formatPrice(getOrderAmount(order))} 결제하기`}
            </Button>
            <button
              type="button"
              onClick={() => setShowCancelModal(true)}
              className="mt-2 w-full min-h-11 text-sm text-text-secondary hover:text-danger transition-colors"
            >
              주문 취소
            </button>
          </div>
        )}
        {order.status !== 'pending' && order.status !== 'cancelled' && order.status !== 'delivered' && (
          <div className="mt-4 pt-4 border-t border-border-light">
            <p className="text-xs text-text-tertiary">
              취소·변경이 필요하시면 <Link href="/contact" className="text-primary hover:underline">고객센터로 문의</Link>해 주세요. 판매자에게 주문이 들어간 뒤에는 취소가 어려울 수 있습니다.
            </p>
          </div>
        )}
      </div>

      {/* Items */}
      <div className="bg-white border border-border rounded-[var(--radius-lg)] p-6 mb-6">
        <h2 className="text-sm font-semibold mb-4">주문 상품</h2>
        <div className="space-y-3">
          {order.items.map((item, i) => (
            <div key={i} className="flex items-center gap-3">
              <OrderItemImage src={item.image} className="w-14 h-14" />
              <div className="flex-1 min-w-0">
                <Link href={`/shop/${item.product_id}`} className="text-sm font-medium line-clamp-2 hover:underline">{item.title}</Link>
                {item.sku_name && <p className="text-xs text-text-tertiary">{item.sku_name}</p>}
                {item.rocket_barcode && <p className="text-xs text-text-tertiary break-all">쿠팡 바코드 {item.rocket_barcode}</p>}
                <p className="text-xs text-text-tertiary">수량: {item.quantity.toLocaleString('ko-KR')}개</p>
              </div>
              <div className="text-right text-sm flex-shrink-0">
                <p className="font-medium">{formatPrice(item.price_krw * item.quantity)}</p>
                <p className="text-xs text-text-tertiary">¥{(item.price_cny * item.quantity).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}</p>
              </div>
            </div>
          ))}
        </div>
        {order.status !== 'pending' && (
          <button
            type="button"
            onClick={handleReorder}
            className="mt-4 w-full inline-flex items-center justify-center gap-1.5 min-h-11 border border-border rounded-[var(--radius-sm)] text-sm font-medium text-text-primary hover:bg-surface-soft transition-colors"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" /> 같은 상품 다시 담기
          </button>
        )}
      </div>

      {order.stock_hold && order.status !== 'pending' && order.status !== 'cancelled' && <StockReleasePanel order={order} />}

      {/* Price Summary — service fee is rolled into product unit price (margin-included) */}
      <div className="bg-white border border-border rounded-[var(--radius-lg)] p-6 mb-6">
        <h2 className="text-sm font-semibold mb-4">결제 정보</h2>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-text-secondary">상품 금액</span>
            <span>{formatPrice(order.total_krw + order.service_fee)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-secondary">국내 배송비</span>
            <span>{formatPrice(order.shipping_fee)}</span>
          </div>
          <div className="border-t border-border pt-2 flex justify-between font-bold text-base">
            <span>{order.status === 'pending' ? '결제할 금액' : '상품 결제 금액'}</span>
            <span className="text-primary-active">
              {formatPrice(order.total_krw + order.service_fee + order.shipping_fee)}
            </span>
          </div>
          <div className="flex justify-between pt-1">
            <span className="text-text-secondary">국제운송 · 통관비</span>
            {hasIntlQuote ? (
              <span>
                {formatPrice(order.intl_shipping_fee!)}
                <span className={`ml-1.5 text-xs font-medium ${order.intl_paid_at ? 'text-success-60' : 'text-primary-active'}`}>
                  {order.intl_paid_at ? '결제 완료' : '결제 대기'}
                </span>
              </span>
            ) : (
              <span className="text-text-secondary">{cnStock ? '출고 신청마다 견적' : '입고 후 견적'}</span>
            )}
          </div>
          {!hasIntlQuote && cnStock && (
            <p className="text-xs text-text-secondary leading-relaxed">
              국제운송비와 통관비는 위 금액에 포함되어 있지 않습니다. 보관 주문은 출고를 신청할 때마다 그 출고분의 무게·부피로 견적을 올려 드리고, 결제하시면 출고됩니다.
            </p>
          )}
          {!hasIntlQuote && !cnStock && (
            <p className="text-xs text-text-secondary leading-relaxed">
              국제운송비와 통관비는 위 금액에 포함되어 있지 않습니다. 상품이 중국 물류센터에 입고되어 무게·부피가 확인되면 이 화면에 견적을 올려 드리고, 결제하시면 출고됩니다. {VOLUME_SURCHARGE_FREE}
            </p>
          )}
        </div>
      </div>

      {/* Order info */}
      <div className="bg-white border border-border rounded-[var(--radius-lg)] p-6">
        <h2 className="text-sm font-semibold mb-4">주문 정보</h2>
        <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-2 text-sm">
          <dt className="text-text-tertiary">주문일</dt>
          <dd>{formatDate(order.created_at)}</dd>
          {order.stock_hold && (
            <>
              <dt className="text-text-tertiary">받는 방식</dt>
              <dd>{order.stock_location === 'kr' ? '한국 창고 보관 후 나눠 받기' : '중국 물류센터 보관 후 나눠 받기'}</dd>
            </>
          )}
          {order.rocket_growth && (
            <>
              <dt className="text-text-tertiary">입고 방식</dt>
              <dd>쿠팡 로켓그로스 입고 (바코드·원산지 부착)</dd>
            </>
          )}
          {(order.packing_reinforce || order.insurance_requested) && (
            <>
              <dt className="text-text-tertiary">부가 서비스</dt>
              <dd>{[order.packing_reinforce && '포장 보강', order.insurance_requested && '운송 보험'].filter(Boolean).join(' · ')}</dd>
            </>
          )}
          {order.request_note && (
            <>
              <dt className="text-text-tertiary">요청사항</dt>
              <dd className="whitespace-pre-line break-words">{order.request_note}</dd>
            </>
          )}
          {order.shipping_address && (
            <>
              <dt className="text-text-tertiary">받는 분</dt>
              <dd>{order.shipping_address.name}{order.shipping_address.phone ? ` · ${order.shipping_address.phone}` : ''}</dd>
              <dt className="text-text-tertiary">배송지</dt>
              <dd>
                {order.shipping_address.postal_code ? `(${order.shipping_address.postal_code}) ` : ''}
                {order.shipping_address.address} {order.shipping_address.detail_address}
              </dd>
            </>
          )}
        </dl>
      </div>

      {/* 리뷰 섹션 (배송 완료 시) */}
      {order.status === 'delivered' && (
        <div className="bg-white border border-border rounded-[var(--radius-lg)] p-6 mt-6">
          <h2 className="text-sm font-semibold mb-4">소싱 후기</h2>
          {existingReview ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-5 h-5 ${s <= existingReview.rating ? 'text-warning fill-warning' : 'text-border'}`}
                  />
                ))}
                <span className="text-xs text-text-tertiary ml-2">{formatDate(existingReview.created_at)}</span>
              </div>
              {existingReview.comment && (
                <p className="text-sm text-text-secondary">{existingReview.comment}</p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-text-tertiary mb-2">이번 소싱은 어떠셨나요?</p>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setReviewRating(s)}
                      className="transition-transform hover:scale-110"
                    >
                      <Star
                        className={`w-8 h-8 ${s <= reviewRating ? 'text-warning fill-warning' : 'text-border hover:text-warning'}`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="소싱 경험을 간단히 작성해주세요 (선택)"
                maxLength={200}
                rows={3}
                className="w-full border border-border rounded-[var(--radius-md)] px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
              <Button
                size="sm"
                onClick={handleReviewSubmit}
                isLoading={isSubmittingReview}
                disabled={reviewRating === 0}
              >
                리뷰 등록
              </Button>
            </div>
          )}
        </div>
      )}

      {/* 취소 확인 모달 */}
      <Modal isOpen={showCancelModal} onClose={() => setShowCancelModal(false)} title="주문 취소">
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            주문 <span className="font-medium text-text-primary">{order.order_number}</span>을 취소하시겠습니까?
          </p>
          <p className="text-xs text-danger bg-danger/5 rounded-[var(--radius-md)] px-3 py-2">
            취소 후에는 되돌릴 수 없습니다.
          </p>
          <div className="flex gap-2 pt-2">
            <Button
              variant="tertiary"
              className="flex-1"
              onClick={() => setShowCancelModal(false)}
              disabled={cancelling}
            >
              돌아가기
            </Button>
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="flex-1 py-2.5 px-4 rounded-[var(--radius-md)] bg-danger text-white text-sm font-medium hover:bg-danger/90 disabled:opacity-50 transition-colors"
            >
              {cancelling ? '취소 중...' : '주문 취소'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
