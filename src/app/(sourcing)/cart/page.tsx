'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Minus, Plus, Trash2, ShoppingCart, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { getCart, updateCartQty, removeFromCart, clearCart, addToCart } from '@/lib/cart';
import { formatPrice } from '@/lib/utils';
import { DOMESTIC_SHIPPING_FEE } from '@/lib/shipping';
import Button from '@/components/ui/Button';
import type { SourcingCartItem } from '@/types';
import { ORDERS_PAUSED, ORDERS_PAUSED_MESSAGE, ORDERS_PAUSED_TITLE } from '@/lib/ordering';

const SHIPPING_FEE = DOMESTIC_SHIPPING_FEE;

export default function CartPage() {
  const router = useRouter();
  const [items, setItems] = useState<SourcingCartItem[]>([]);
  // 장바구니는 기기에 저장돼 있어 마운트 후에야 읽는다 — 읽기 전에 '비어 있습니다'가 잠깐 뜨지 않게 한다
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(() => {
    setItems(getCart());
    setLoaded(true);
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const handleQty = (item: SourcingCartItem, delta: number) => {
    const min = item.min_order || 1;
    const next = item.quantity + delta;
    if (next < min) return;
    updateCartQty(item.product_id, item.sku_id, next);
    reload();
  };

  const handleQtyInput = (item: SourcingCartItem, raw: string) => {
    const parsed = parseInt(raw.replace(/\D/g, '').slice(0, 7), 10);
    updateCartQty(item.product_id, item.sku_id, Math.max(item.min_order || 1, parsed || 0));
    reload();
  };

  // 한 번의 탭으로 지워지므로 되돌리기를 제공한다
  const restore = (removed: SourcingCartItem[]) => {
    removed.forEach((r) => addToCart(r));
    reload();
  };
  const undoToast = (message: string, removed: SourcingCartItem[]) =>
    toast(
      (t) => (
        <span className="flex items-center gap-3 text-sm">
          {message}
          <button
            type="button"
            className="font-semibold text-primary-active underline"
            onClick={() => {
              restore(removed);
              toast.dismiss(t.id);
            }}
          >
            되돌리기
          </button>
        </span>
      ),
      { duration: 6000 }
    );

  const handleRemove = (item: SourcingCartItem) => {
    removeFromCart(item.product_id, item.sku_id);
    reload();
    undoToast('상품을 삭제했습니다.', [item]);
  };

  const handleClear = () => {
    const removed = items;
    clearCart();
    reload();
    undoToast('장바구니를 비웠습니다.', removed);
  };

  // price_krw is already the displayed Ddalkkak unit price (margin baked in by mapper).
  // Backend reconciliation stays unchanged — see /api/sourcing/orders.
  const subtotal = items.reduce((s, i) => s + i.price_krw * i.quantity, 0);
  const subtotalCny = items.reduce((s, i) => s + i.price_cny * i.quantity, 0);
  const total = subtotal + SHIPPING_FEE;

  // 주문 생성은 결제 단계(/checkout)에서 사업자정보·약관 검증 후 처리
  const handleCheckout = () => {
    if (items.length === 0 || ORDERS_PAUSED) return;
    router.push('/checkout');
  };

  if (!loaded) {
    return <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 min-h-[50vh]" aria-busy="true" />;
  }

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 sm:py-20 text-center">
        <ShoppingCart className="w-14 h-14 text-muted-soft mx-auto mb-4" aria-hidden="true" />
        <h1 className="text-lg font-semibold text-ink mb-2">장바구니가 비어 있습니다</h1>
        <p className="text-sm text-muted mb-6">마음에 드는 상품을 담아 보세요</p>
        <Link
          href="/shop"
          className="inline-flex items-center justify-center min-h-11 px-5 py-2.5 text-[15px] font-medium leading-[1.25] bg-primary text-on-primary hover:bg-primary-active rounded-[var(--radius-sm)] transition-colors"
        >
          상품 둘러보기
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Link href="/shop" aria-label="쇼핑 계속하기" className="w-11 h-11 -ml-3 flex items-center justify-center text-muted hover:text-ink transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-xl font-bold text-ink">
            장바구니 <span className="text-primary-active" aria-label={`${items.length}개`}>{items.length}</span>
          </h1>
        </div>
        <button
          type="button"
          onClick={handleClear}
          className="min-h-11 pl-3 text-sm text-muted hover:text-error transition-colors"
        >
          전체 삭제
        </button>
      </div>

      <div className="lg:grid lg:grid-cols-3 lg:gap-8">
        {/* 상품 목록 */}
        <div className="lg:col-span-2 space-y-3 mb-6 lg:mb-0">
          {items.map((item) => {
            const key = item.product_id + (item.sku_id || '');
            return (
              <div key={key} className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-3 sm:p-4 flex gap-3 sm:gap-4">
                <Link
                  href={`/shop/${item.product_id}`}
                  aria-label={`${item.title} 상품 보기`}
                  className="block w-16 h-16 bg-surface-soft rounded-[var(--radius-sm)] flex-shrink-0 overflow-hidden"
                >
                  {item.image ? (
                    // next/image 최적화는 쿼리스트링 있는 로컬 경로(이미지 프록시)를 400으로 거부하므로
                    // ProductCard와 동일하게 일반 img + 프록시 사용
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/image-proxy?url=${encodeURIComponent(item.image)}`}
                      alt=""
                      width={64}
                      height={64}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-2xl">📦</div>
                  )}
                </Link>

                <div className="flex-1 min-w-0">
                  <Link href={`/shop/${item.product_id}`} className="block text-sm font-medium text-ink line-clamp-2 mb-1 hover:underline underline-offset-2">
                    {item.title}
                  </Link>
                  {item.sku_name && (
                    <p className="text-xs text-muted break-words">옵션: {item.sku_name}</p>
                  )}
                  {item.min_order && item.min_order > 1 && (
                    <p className="text-xs text-warning-60 mt-0.5">최소 주문 수량 {item.min_order.toLocaleString('ko-KR')}개</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-x-2 mt-1">
                    {/* 수량 조절 */}
                    <div className="flex items-center">
                      <button
                        type="button"
                        aria-label="수량 줄이기"
                        onClick={() => handleQty(item, -1)}
                        disabled={item.quantity <= (item.min_order || 1)}
                        className="w-11 h-11 -ml-2 flex items-center justify-center disabled:opacity-40"
                      >
                        <span className="w-8 h-8 rounded-full border border-hairline flex items-center justify-center">
                          <Minus className="w-3.5 h-3.5" />
                        </span>
                      </button>
                      <input
                        key={`${key}:${item.quantity}`}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label="수량"
                        defaultValue={item.quantity}
                        onBlur={(e) => handleQtyInput(item, e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                        className="w-14 h-9 text-center text-base font-medium border border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:border-ink"
                      />
                      <button
                        type="button"
                        aria-label="수량 늘리기"
                        onClick={() => handleQty(item, 1)}
                        className="w-11 h-11 flex items-center justify-center"
                      >
                        <span className="w-8 h-8 rounded-full border border-hairline flex items-center justify-center">
                          <Plus className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    </div>

                    {/* 가격 + 삭제 */}
                    <div className="flex items-center gap-1 ml-auto">
                      <div className="text-right whitespace-nowrap">
                        <p className="text-sm font-bold text-ink">
                          {formatPrice(item.price_krw * item.quantity)}
                        </p>
                        <p className="text-xs text-muted">
                          ¥{(item.price_cny * item.quantity).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`${item.title} 삭제`}
                        onClick={() => handleRemove(item)}
                        className="w-11 h-11 -mr-3 flex items-center justify-center text-muted hover:text-error transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 결제 요약 */}
        <div className="lg:col-span-1">
          <div className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5 sticky top-20">
            <h2 className="text-sm font-semibold mb-4">결제 요약</h2>
            <div className="space-y-2.5 text-sm mb-4">
              <div className="flex justify-between">
                <span className="text-muted">상품 금액</span>
                <div className="text-right">
                  <p>{formatPrice(subtotal)}</p>
                  <p className="text-xs text-muted">¥{subtotalCny.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}</p>
                </div>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">국내 배송비(예상)</span>
                <span>{formatPrice(SHIPPING_FEE)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">국제운송 · 통관비</span>
                <span className="text-body">별도 견적</span>
              </div>
              <div className="border-t border-hairline pt-2.5 flex justify-between font-bold text-base">
                <span>지금 결제할 금액</span>
                <span className="text-primary-active">{formatPrice(total)}</span>
              </div>
              <p className="text-xs text-body leading-relaxed">
                국제운송비와 통관비(관·부가세)는 무게·부피 확인 후 견적을 따로 안내드리며 이 금액에 포함되어 있지 않습니다.
                제주·도서산간은 결제 단계에서 +3,000원이 적용됩니다. 소싱 주문은 사업자 회원 전용입니다.
              </p>
            </div>
            {ORDERS_PAUSED && (
              <div role="status" className="mb-3 rounded-[var(--radius-sm)] border border-warning/30 bg-warning-5 px-3 py-2.5">
                <p className="text-sm font-semibold text-ink">{ORDERS_PAUSED_TITLE}</p>
                <p className="text-xs text-body mt-0.5 leading-relaxed">{ORDERS_PAUSED_MESSAGE}</p>
              </div>
            )}
            <Button
              size="lg"
              className="w-full"
              onClick={handleCheckout}
              disabled={ORDERS_PAUSED}
            >
              {ORDERS_PAUSED ? '주문 준비 중' : '주문하기'}
            </Button>
            <Link href="/shop" className="flex items-center justify-center min-h-11 text-sm text-muted hover:text-ink mt-1 transition-colors">
              쇼핑 계속하기
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
