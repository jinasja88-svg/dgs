'use client';

import { useState, use, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Minus, Plus, ShoppingCart, ArrowLeft, Heart, ExternalLink, AlertCircle, AlertTriangle, Star, MessageSquare, Factory, PackageCheck, ShieldCheck, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import Skeleton from '@/components/ui/Skeleton';
import Modal from '@/components/ui/Modal';
import { formatPrice, cn } from '@/lib/utils';
import { addToCart, setBuyNowItem } from '@/lib/cart';
import { DOMESTIC_SHIPPING_FEE } from '@/lib/shipping';
import { getTierForQuantity, getUnitPrice } from '@/lib/sourcing/pricing';
import { addRecentlyViewed } from '@/lib/recently-viewed';
import { createClient } from '@/lib/supabase';
import { ORDERS_PAUSED, ORDERS_PAUSED_MESSAGE, ORDERS_PAUSED_TITLE } from '@/lib/ordering';
import { getImportNotices } from '@/lib/sourcing/import-rules';
import { SHIPPING_METHODS } from '@/lib/fulfillment';
import type { SourcingProduct } from '@/types';

const WISHLIST_KEY = 'ddalkkak-wishlist';

function proxyImg(url: string): string {
  if (!url) return '';
  if (url.includes('alicdn.com') || url.includes('1688.com/img')) {
    return `/api/image-proxy?url=${encodeURIComponent(url)}`;
  }
  return url;
}

function displayProductNotices(product: SourcingProduct | null) {
  return product ? getImportNotices({ title: product.title, title_zh: product.title_zh, category: product.category }) : [];
}

function formatNumber(value?: number): string | null {
  if (!value || value <= 0) return null;
  return value.toLocaleString('ko-KR');
}

function formatCny(value?: number): string | null {
  if (!value || value <= 0) return null;
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(2);
}

export default function ProductDetailPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [selectedSku, setSelectedSku] = useState<string | null>(null);
  // URL 파라미터의 min_order로 초기값 설정 — API 로드 전에도 올바른 최솟값으로 시작
  const [quantity, setQuantity] = useState(() => {
    const minOrderParam = searchParams.get('min_order');
    return minOrderParam ? Math.max(1, parseInt(minOrderParam)) : 1;
  });
  const [isOrdering, setIsOrdering] = useState(false);
  const [addedToCart, setAddedToCart] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  // URL 파라미터에서 검색 결과 기본 정보 추출 (상세 API 실패 시 폴백)
  const fallbackProduct: SourcingProduct | null = (() => {
    const title = searchParams.get('title');
    const image = searchParams.get('image');
    const price_krw = searchParams.get('price_krw');
    const price_cny = searchParams.get('price_cny');
    const seller = searchParams.get('seller');
    const min_order = searchParams.get('min_order');
    const sales_monthly = searchParams.get('sales_monthly');
    const repurchase_rate = searchParams.get('repurchase_rate');
    const rating = searchParams.get('rating');
    if (!title) return null;
    return {
      product_id: productId,
      title,
      title_zh: title,
      price_krw: Number(price_krw) || 0,
      price_cny: Number(price_cny) || 0,
      images: image ? [decodeURIComponent(image)] : [],
      skus: [],
      seller: seller ? { name: decodeURIComponent(seller) } : null,
      stock: 0,
      min_order: min_order ? Math.max(1, parseInt(min_order)) : undefined,
      sales_monthly: sales_monthly ? Number(sales_monthly) : undefined,
      repurchase_rate: repurchase_rate ? Number(repurchase_rate) : undefined,
      rating: rating ? Number(rating) : undefined,
    };
  })();

  const { data: product, isLoading, isError, refetch, isFetching } = useQuery<SourcingProduct>({
    queryKey: ['sourcing-product', productId],
    queryFn: async () => {
      const r = await fetch(`/api/sourcing/product/${productId}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error || '상품을 불러오지 못했습니다');
      return json;
    },
    retry: false,
  });

  // 상세 API 실패 시 검색 결과 fallback 사용 (hooks 이후, 조건부 렌더링 이전에 선언)
  const displayProduct = product || fallbackProduct || null;

  // 공급자의 딸깍소싱 실제 주문 실적 (배송 완료 3건 이상일 때만 표시)
  const sellerKey = (product?.seller?.name_zh || product?.seller?.name || '').trim();
  const { data: sellerStats } = useQuery<{ verified: boolean; delivered_orders?: number; inspected_orders?: number; issue_orders?: number }>({
    queryKey: ['seller-stats', sellerKey],
    queryFn: async () => {
      const r = await fetch(`/api/sourcing/seller-stats?seller=${encodeURIComponent(sellerKey)}`);
      return r.ok ? r.json() : { verified: false };
    },
    enabled: !!sellerKey,
    staleTime: 10 * 60_000,
  });
  // 상품명 기준 수입 주의 안내 (배터리·드론·식물 등 배송 불가 품목, KC 인증 대상 등)
  const importNotices = displayProductNotices(product || fallbackProduct || null);

  const selectedSkuData = displayProduct?.skus?.find((s) => s.sku_id === selectedSku);
  // 단가는 서버 주문 검증과 같은 규칙(옵션가 또는 수량 구간가)으로 계산한다. 마진은 mapper가 이미 반영.
  const unitPrice = displayProduct
    ? getUnitPrice(displayProduct, selectedSkuData?.sku_id, quantity)
    : { price_cny: 0, price_krw: 0 };
  const currentPrice = unitPrice.price_krw;
  const currentPriceCny = unitPrice.price_cny;
  const currentPriceCnyMax = selectedSkuData ? undefined : displayProduct?.price_cny_max;
  const skuPricesDiffer = new Set((displayProduct?.skus ?? []).map((s) => s.price_cny)).size > 1;
  // 구간가가 실제 단가에 적용되는 상품에서만 현재 구간을 강조하고 장바구니에 구간표를 함께 담는다
  const appliedTiers = !skuPricesDiffer ? displayProduct?.tier_prices : undefined;
  const activeTier = getTierForQuantity(appliedTiers, quantity);
  const minOrder = displayProduct?.min_order || 1;
  const shippingFee = DOMESTIC_SHIPPING_FEE;
  const totalPrice = currentPrice * quantity + shippingFee;
  // 옵션·가격은 상세 응답이 와야 확정된다. 검색 결과만으로 그린 화면에서는 주문을 막는다.
  const canPurchase = !!product && !isLoading;
  const optionsRef = useRef<HTMLDivElement>(null);
  const monthlySales = formatNumber(displayProduct?.sales_monthly);
  const saleCount = formatNumber(displayProduct?.sale_count);
  const salesLabel = monthlySales ? '월 판매량' : '판매 수량';
  const salesValue = monthlySales ? `${monthlySales}개` : saleCount ? `${saleCount}개` : '-';
  const repurchasePct = displayProduct?.repurchase_rate ?? displayProduct?.seller?.repurchase_rate;
  const rating = displayProduct?.rating ?? displayProduct?.seller?.rating;
  const extraServiceLabels = displayProduct?.service_labels?.filter((label) => {
    if (label === '7일 반품' && displayProduct.return_in_7d) return false;
    if (label === '1688 엄선' && displayProduct.is_1688_select) return false;
    return true;
  });

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setIsLoggedIn(true);
        fetch('/api/sourcing/wishlist')
          .then((r) => r.json())
          .then((dbItems: { product_id: string }[]) => {
            if (Array.isArray(dbItems)) {
              setIsWishlisted(dbItems.some((i) => i.product_id === productId));
            }
          })
          .catch(() => {});
      } else {
        setIsLoggedIn(false);
        try {
          const wishlist = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
          setIsWishlisted(wishlist.some((item: { product_id: string }) => item.product_id === productId));
        } catch {}
      }
    });
  }, [productId]);

  // 상품 로드 완료 시 min_order로 초기 수량 설정
  useEffect(() => {
    if (displayProduct?.min_order && displayProduct.min_order > 1) {
      setQuantity(displayProduct.min_order);
    }
  }, [displayProduct?.product_id, displayProduct?.min_order]);

  // 상품 로드 완료 시 최근 본 상품 저장
  useEffect(() => {
    if (displayProduct) {
      addRecentlyViewed({
        product_id: displayProduct.product_id,
        title: displayProduct.title,
        image: displayProduct.images[0] || '',
        price_krw: displayProduct.price_krw,
      });
    }
  }, [displayProduct?.product_id]);

  const toggleWishlist = async () => {
    if (!displayProduct) return;

    if (isLoggedIn) {
      try {
      if (isWishlisted) {
        const res = await fetch(`/api/sourcing/wishlist?product_id=${productId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error();
        setIsWishlisted(false);
        toast.success('찜목록에서 제거했습니다');
      } else {
        const res = await fetch('/api/sourcing/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_id: displayProduct.product_id,
            title: displayProduct.title,
            title_zh: displayProduct.title_zh,
            image: displayProduct.images[0] || '',
            price_krw: displayProduct.price_krw,
            price_cny: displayProduct.price_cny,
            seller_name: displayProduct.seller?.name,
          }),
        });
        if (!res.ok) throw new Error();
        setIsWishlisted(true);
        toast.success('찜목록에 추가했습니다');
      }
      } catch {
        toast.error('찜 목록을 변경하지 못했습니다. 잠시 후 다시 시도해주세요.');
      }
    } else {
      try {
        const wishlist = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
        if (isWishlisted) {
          const updated = wishlist.filter((item: { product_id: string }) => item.product_id !== productId);
          localStorage.setItem(WISHLIST_KEY, JSON.stringify(updated));
          setIsWishlisted(false);
          toast.success('찜목록에서 제거했습니다');
        } else {
          wishlist.push({
            product_id: displayProduct.product_id,
            title: displayProduct.title,
            title_zh: displayProduct.title_zh,
            image: displayProduct.images[0] || '',
            price_krw: displayProduct.price_krw,
            price_cny: displayProduct.price_cny,
            seller_name: displayProduct.seller?.name,
            added_at: new Date().toISOString(),
          });
          localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlist));
          setIsWishlisted(true);
          toast.success('찜목록에 추가했습니다');
        }
      } catch {}
    }
  };

  /** 주문 가능한 상태인지 확인하고, 아니면 이유를 알리며 옵션 영역으로 이동한다 */
  const ensureReadyToPurchase = (): boolean => {
    if (!canPurchase) {
      toast.error(isError ? '상품 상세 정보를 불러오지 못했습니다. 다시 시도해주세요.' : '상품 정보를 불러오는 중입니다.');
      return false;
    }
    if (displayProduct?.skus?.length && !selectedSku) {
      toast.error('옵션을 선택해주세요.');
      optionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    if (quantity < minOrder) {
      toast.error(`최소 주문 수량은 ${minOrder}개입니다.`);
      return false;
    }
    return true;
  };

  const handleAddToCart = () => {
    if (!ensureReadyToPurchase()) return;
    addToCart({
      product_id: displayProduct!.product_id,
      title: displayProduct!.title,
      image: displayProduct!.images[0] || '',
      sku_id: selectedSkuData?.sku_id,
      sku_name: selectedSkuData?.name,
      quantity,
      price_cny: currentPriceCny,
      price_krw: currentPrice,
      min_order: minOrder,
      tier_prices: appliedTiers,
    });
    toast.success('장바구니에 담았습니다!');
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2000);
  };

  const handleOrder = () => {
    if (ORDERS_PAUSED) {
      toast(ORDERS_PAUSED_TITLE);
      return;
    }
    if (!ensureReadyToPurchase()) return;

    setIsOrdering(true);
    setBuyNowItem({
      product_id: displayProduct!.product_id,
      title: displayProduct!.title,
      image: displayProduct!.images[0] || '',
      sku_id: selectedSkuData?.sku_id,
      sku_name: selectedSkuData?.name,
      quantity,
      price_cny: currentPriceCny,
      price_krw: currentPrice,
      min_order: minOrder,
      tier_prices: appliedTiers,
    });
    router.push('/checkout?mode=buy-now');
  };

  if (!isLoading && !displayProduct) {
    return (
      <div className="p-6 lg:p-8 text-center py-20">
        <p className="text-text-tertiary mb-4">상품 정보를 불러올 수 없습니다.</p>
        <div className="flex gap-3 justify-center">
          <Link href="/shop" className="text-primary hover:underline">목록으로 돌아가기</Link>
          <a
            href={`https://detail.1688.com/offer/${productId}.html`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline inline-flex items-center gap-1"
          >
            1688에서 보기 <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    );
  }

  if (isLoading && !fallbackProduct) {
    return (
      <div className="p-6 lg:p-8">
        <div className="grid md:grid-cols-2 gap-8">
          <Skeleton className="aspect-square" />
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      {/* 검색어·필터·스크롤 위치를 잃지 않도록 이전 화면으로 돌아간다 (직접 진입이면 목록으로) */}
      <button
        type="button"
        onClick={() => (window.history.length > 1 ? router.back() : router.push('/shop'))}
        className="inline-flex items-center gap-1 text-sm text-text-tertiary hover:text-primary mb-4 sm:mb-6 py-2 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> 검색 결과로
      </button>

      {isError && (
        <div role="alert" className="mb-4 flex items-start gap-3 rounded-[var(--radius-md)] border border-border bg-surface-soft p-4 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-danger mt-0.5" />
          <div className="flex-1">
            <p className="font-medium text-text-primary">옵션·재고 등 상세 정보를 불러오지 못했습니다.</p>
            <p className="text-text-tertiary mt-0.5">상세 정보가 확인되어야 주문할 수 있습니다.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => refetch()} isLoading={isFetching}>
            다시 시도
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Image Gallery — min-w-0: 썸네일 가로 스크롤 줄이 그리드 칸을 화면 밖으로 밀어내지 않게 */}
        <div className="min-w-0">
          <div className="aspect-square bg-white rounded-[var(--radius-lg)] overflow-hidden flex items-center justify-center border border-border-light">
            {displayProduct!.images[selectedImageIndex] ? (
              <img
                src={proxyImg(displayProduct!.images[selectedImageIndex])}
                alt={displayProduct!.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="text-6xl">📦</span>
            )}
          </div>
          {displayProduct!.images.length > 1 && (
            <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
              {displayProduct!.images.map((img, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedImageIndex(i)}
                  aria-label={`상품 이미지 ${i + 1} 보기`}
                  aria-pressed={selectedImageIndex === i}
                  className={`w-16 h-16 flex-shrink-0 rounded-[var(--radius-sm)] overflow-hidden border-2 transition-colors ${
                    selectedImageIndex === i ? 'border-primary' : 'border-transparent'
                  }`}
                >
                  <img src={proxyImg(img)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Info */}
        <div>
          <div className="bg-white rounded-[var(--radius-lg)] border border-border-light p-4 sm:p-6">
            <h1 className="text-xl font-bold text-text-primary mb-1">{displayProduct!.title}</h1>
            {/* 번역된 상품명 아래에는 원문을 기본으로 숨기고, 1688 검색·대조용으로만 펼쳐 보게 한다 */}
            {displayProduct!.title_zh && /[\u4e00-\u9fff]/.test(displayProduct!.title_zh) ? (
              <details className="mb-4 text-sm text-text-tertiary">
                <summary className="cursor-pointer select-none w-fit">중국어 원문 보기</summary>
                <p className="mt-1 break-all">{displayProduct!.title_zh}</p>
              </details>
            ) : (
              <div className="mb-4" />
            )}

            <div className="flex items-baseline gap-3 mb-6">
              <span className="text-3xl font-bold text-primary">{formatPrice(currentPrice)}</span>
              <span className="text-sm text-text-tertiary">
                ¥{formatCny(currentPriceCny)}{currentPriceCnyMax ? `~${formatCny(currentPriceCnyMax)}` : ''}
              </span>
              <span className="text-xs text-text-tertiary">{displayProduct!.import_unit_label || '수입 시 예상 단가'}</span>
            </div>

            {displayProduct!.seller && (
              <div className="p-4 bg-surface-soft rounded-[var(--radius-md)] mb-4 text-sm">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-semibold text-ink">{displayProduct!.seller.name}</span>
                  {rating && (
                    <span className="inline-flex items-center gap-1 text-ink">
                      <Star className="w-3.5 h-3.5 fill-ink stroke-ink" />
                      {rating.toFixed(1)}
                    </span>
                  )}
                  {displayProduct!.seller.years && <span className="text-text-tertiary">{displayProduct!.seller.years}년 거래</span>}
                  {displayProduct!.seller.location && <span className="text-text-tertiary">{displayProduct!.seller.location}</span>}
                </div>
                {sellerStats?.verified && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-success-60">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    딸깍소싱 배송 완료 {sellerStats.delivered_orders}건
                    {sellerStats.inspected_orders ? ` · 검수 ${sellerStats.inspected_orders}건 중 문제 ${sellerStats.issue_orders ?? 0}건` : ''}
                  </p>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                  <InfoStat label={salesLabel} value={salesValue} />
                  <InfoStat label="재구매율" value={repurchasePct != null ? `${Math.round(repurchasePct)}%` : '-'} />
                  <InfoStat label="재고" value={displayProduct!.stock ? `${formatNumber(displayProduct!.stock)}개` : '-'} />
                  <InfoStat label="최소 주문" value={`${displayProduct!.min_order || 1}개`} />
                </div>
              </div>
            )}

            {(extraServiceLabels?.length || displayProduct!.is_super_factory || displayProduct!.free_shipping || displayProduct!.ships_in_24h || displayProduct!.return_in_7d || displayProduct!.is_1688_select) && (
              <div className="flex flex-wrap gap-2 mb-6">
                {displayProduct!.is_1688_select && <SignalBadge icon={<ShieldCheck className="w-3.5 h-3.5" />} label="1688 엄선" />}
                {displayProduct!.is_super_factory && <SignalBadge icon={<Factory className="w-3.5 h-3.5" />} label="인증 공장" />}
                {displayProduct!.ships_in_24h && <SignalBadge icon={<Truck className="w-3.5 h-3.5" />} label="24시간 내 발송" />}
                {displayProduct!.free_shipping && <SignalBadge icon={<PackageCheck className="w-3.5 h-3.5" />} label="무료배송" />}
                {displayProduct!.return_in_7d && <SignalBadge icon={<ShieldCheck className="w-3.5 h-3.5" />} label="7일 반품" />}
                {extraServiceLabels?.map((label) => (
                  <SignalBadge key={label} label={label} />
                ))}
              </div>
            )}

            {(displayProduct!.weight_kg || displayProduct!.dimensions) && (
              <div className="flex flex-wrap gap-x-6 gap-y-1 mb-6 text-sm">
                {displayProduct!.weight_kg && (
                  <div>
                    <span className="text-text-tertiary">단위 무게 </span>
                    <span className="text-text-primary font-medium">{displayProduct!.weight_kg}kg</span>
                  </div>
                )}
                {displayProduct!.dimensions && (
                  <div>
                    <span className="text-text-tertiary">규격 </span>
                    <span className="text-text-primary font-medium">{displayProduct!.dimensions}</span>
                  </div>
                )}
              </div>
            )}

            {/* 구간이 하나뿐이면 기본가와 같으므로 표를 보여주지 않는다 */}
            {displayProduct!.tier_prices && displayProduct!.tier_prices.length > 1 && (
              <div className="mb-6">
                <p className="text-sm font-medium text-text-primary mb-2">
                  구간 단가
                  <span className="ml-2 text-xs font-normal text-text-tertiary">
                    {appliedTiers ? '수량에 따라 단가가 자동 적용됩니다' : '옵션별 가격이 달라 참고용입니다'}
                  </span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {displayProduct!.tier_prices.slice(0, 6).map((tier) => {
                    const isActive = !!activeTier && activeTier === tier;
                    const body = (
                      <>
                        <p className="text-xs text-text-tertiary">{(tier.begin_num || 1).toLocaleString('ko-KR')}개 이상{isActive && ' · 적용 중'}</p>
                        <p className={cn('text-sm font-semibold', isActive ? 'text-primary-active' : 'text-ink')}>{formatPrice(tier.price_krw)}</p>
                        <p className="text-xs text-text-tertiary">¥{formatCny(tier.price_cny)}</p>
                      </>
                    );
                    const tierClass = cn(
                      'rounded-[var(--radius-sm)] border p-2 text-left',
                      isActive ? 'border-primary bg-primary-5' : 'border-border-light'
                    );
                    // 구간가가 적용되는 상품이면 눌러서 그 수량으로 바로 맞출 수 있다
                    return appliedTiers ? (
                      <button
                        key={`${tier.begin_num}-${tier.price_cny}`}
                        type="button"
                        onClick={() => setQuantity(Math.max(tier.begin_num || 1, minOrder))}
                        className={cn(tierClass, 'hover:border-primary transition-colors')}
                      >
                        {body}
                      </button>
                    ) : (
                      <div key={`${tier.begin_num}-${tier.price_cny}`} className={tierClass}>{body}</div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SKU Selection */}
            {displayProduct!.skus?.length > 0 && (
              <div className="mb-6 scroll-mt-32" ref={optionsRef}>
                <p className="text-sm font-medium text-text-primary mb-2">
                  옵션 선택
                  <span className="ml-2 text-xs font-normal text-text-tertiary">{displayProduct!.skus.length}개</span>
                </p>
                {/* 옵션이 많은 상품은 화면을 다 차지하지 않도록 영역 안에서 스크롤 */}
                <div role="radiogroup" aria-label="옵션 선택" className="flex flex-wrap gap-2 max-h-72 overflow-y-auto pr-1">
                  {displayProduct!.skus?.map((sku) => (
                    <button
                      key={sku.sku_id}
                      type="button"
                      role="radio"
                      aria-checked={selectedSku === sku.sku_id}
                      onClick={() => setSelectedSku(sku.sku_id)}
                      className={cn(
                        'min-h-11 px-4 py-2 border rounded-[var(--radius-md)] text-sm text-left transition-colors',
                        selectedSku === sku.sku_id
                          ? 'border-primary bg-primary-5 text-primary-active font-medium'
                          : 'border-border text-text-secondary hover:border-primary'
                      )}
                    >
                      {sku.name}
                      {skuPricesDiffer && (
                        <span className="block text-xs text-text-tertiary font-normal">{formatPrice(sku.price_krw)}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quantity */}
            <div className="mb-6">
              <label htmlFor="order-quantity" className="text-sm font-medium text-text-primary mb-2 block">수량</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="수량 줄이기"
                  onClick={() => setQuantity(Math.max(minOrder, quantity - 1))}
                  disabled={quantity <= minOrder}
                  className="w-11 h-11 flex items-center justify-center border border-border rounded-[var(--radius-sm)] hover:bg-surface-soft disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Minus className="w-4 h-4" />
                </button>
                {/* 대량 주문은 직접 입력. 입력 중에는 빈 값·최소 미만도 허용하고 포커스를 떠날 때 보정한다 */}
                <input
                  id="order-quantity"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={quantity || ''}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 7);
                    setQuantity(digits ? parseInt(digits, 10) : 0);
                  }}
                  onBlur={() => setQuantity((q) => Math.max(minOrder, q || minOrder))}
                  className="w-24 h-11 text-center text-base font-medium border border-border rounded-[var(--radius-sm)] focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  aria-label="수량 늘리기"
                  onClick={() => setQuantity(Math.max(minOrder, quantity + 1))}
                  className="w-11 h-11 flex items-center justify-center border border-border rounded-[var(--radius-sm)] hover:bg-surface-soft"
                >
                  <Plus className="w-4 h-4" />
                </button>
                {minOrder > 1 && (
                  <span className="text-xs text-text-tertiary">최소 주문 {minOrder.toLocaleString('ko-KR')}개</span>
                )}
              </div>
            </div>

            {/* Price breakdown */}
            {importNotices.length > 0 && (
              <div role="note" aria-label="수입 주의 안내" className="mb-4 rounded-[var(--radius-md)] border border-warning/30 bg-warning-5 p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0" aria-hidden="true" />
                  주문 전에 확인해 주세요
                </p>
                <ul className="mt-2 space-y-2">
                  {importNotices.map((n) => (
                    <li key={n.id} className="text-xs text-text-secondary leading-relaxed">
                      <span className="font-semibold text-ink">{n.title}</span>
                      <span className="block">{n.body}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-text-tertiary leading-relaxed">상품명을 기준으로 한 자동 안내이며 실제와 다를 수 있습니다.</p>
              </div>
            )}

            <div className="bg-surface-soft rounded-[var(--radius-md)] p-4 mb-6 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">상품 금액</span>
                <span>{formatPrice(currentPrice * quantity)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">국내 배송비</span>
                <span>{formatPrice(shippingFee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">국제운송 · 통관비</span>
                <span className="text-text-secondary">입고 후 견적</span>
              </div>
              <div className="border-t border-hairline pt-2 flex justify-between font-bold text-base">
                <span>지금 결제할 금액</span>
                <span className="text-primary-active">{formatPrice(totalPrice)}</span>
              </div>
              <p className="text-xs text-text-secondary leading-relaxed">
                국제운송비와 통관비(관·부가세)는 이 금액에 포함되어 있지 않습니다. 상품이 중국 물류센터에 입고되어 무게·부피가 확인되면 견적을 안내드리고, 결제하시면 한국으로 출고됩니다({SHIPPING_METHODS.sea.label} {SHIPPING_METHODS.sea.leadTime}, {SHIPPING_METHODS.air.label} {SHIPPING_METHODS.air.leadTime}).
                소싱 주문은 사업자 회원 전용입니다(주문 시 사업자 정보 입력).
              </p>
            </div>

            <div className="flex gap-2 mb-3">
              <Button
                variant="secondary"
                onClick={handleAddToCart}
                disabled={!canPurchase}
                size="lg"
                className="flex-1"
              >
                <ShoppingCart className="w-5 h-5 mr-2" />
                {addedToCart ? '담겼습니다!' : '장바구니'}
              </Button>
              <button
                type="button"
                onClick={toggleWishlist}
                aria-label={isWishlisted ? '찜 해제' : '찜하기'}
                aria-pressed={isWishlisted}
                className={cn(
                  'w-12 h-12 flex items-center justify-center border rounded-[var(--radius-md)] transition-colors flex-shrink-0',
                  isWishlisted
                    ? 'border-danger bg-danger-5 text-danger'
                    : 'border-border text-text-tertiary hover:border-danger hover:text-danger'
                )}
              >
                <Heart className={cn('w-5 h-5', isWishlisted && 'fill-current')} />
              </button>
            </div>
            {ORDERS_PAUSED && (
              <div role="status" className="mb-3 rounded-[var(--radius-sm)] border border-warning/30 bg-warning-5 px-3 py-2.5">
                <p className="text-sm font-semibold text-ink">{ORDERS_PAUSED_TITLE}</p>
                <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">{ORDERS_PAUSED_MESSAGE}</p>
              </div>
            )}
            <Button
              onClick={handleOrder}
              isLoading={isOrdering}
              disabled={!canPurchase || ORDERS_PAUSED}
              size="lg"
              className="w-full"
            >
              {ORDERS_PAUSED ? '주문 준비 중' : isLoading ? '옵션 불러오는 중…' : '소싱 주문하기'}
            </Button>
          </div>
        </div>
      </div>

      {/* 1688 구매자 리뷰 */}
      <RatingsSection productId={productId} />

      {displayProduct!.product_props && displayProduct!.product_props.length > 0 && (
        <ProductPropsSection props={displayProduct!.product_props} />
      )}

      {/* 1688 상세 페이지 */}
      <DetailSection productId={productId} />
      {/* 모바일 하단 고정 구매 바 — 스크롤 위치와 무관하게 담기/주문 가능 */}
      <MobileActionBarSpacer />
      <div className="md:hidden fixed inset-x-0 bottom-0 z-30 bg-white border-t border-border px-3 pt-2 pb-[calc(0.5rem+var(--safe-area-bottom))] min-h-16 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-text-secondary leading-tight">{ORDERS_PAUSED ? '배송 준비 중 · 아직 주문 불가' : '지금 결제 · 국제운송비 별도'}</p>
          <p className="text-base font-bold text-primary-active leading-tight truncate">{formatPrice(totalPrice)}</p>
        </div>
        <Button variant="secondary" onClick={handleAddToCart} disabled={!canPurchase} aria-label="장바구니 담기" className="flex-shrink-0 px-3">
          <ShoppingCart className="w-5 h-5" />
        </Button>
        <Button onClick={handleOrder} isLoading={isOrdering} disabled={!canPurchase || ORDERS_PAUSED} className="flex-shrink-0">
          {ORDERS_PAUSED ? '주문 준비 중' : isLoading ? '불러오는 중…' : '소싱 주문하기'}
        </Button>
      </div>
    </div>
  );
}

function InfoStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-sm)] bg-canvas px-3 py-2 border border-border-light">
      <p className="text-[11px] text-text-tertiary">{label}</p>
      <p className="text-sm font-semibold text-ink mt-0.5">{value}</p>
    </div>
  );
}

function SignalBadge({ label, icon }: { label: string; icon?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border-light bg-canvas px-3 py-1 text-xs font-medium text-ink">
      {icon}
      {label}
    </span>
  );
}

function ProductPropsSection({ props }: { props: Array<Record<string, string>> }) {
  const entries = props.flatMap((prop) => Object.entries(prop)).filter(([key, value]) => key && value);
  if (!entries.length) return null;

  return (
    <div className="mt-8">
      <h2 className="text-base font-semibold text-text-primary mb-3">상품 속성</h2>
      <div className="border border-border-light rounded-[var(--radius-lg)] overflow-hidden bg-white">
        <dl className="grid sm:grid-cols-2">
          {entries.slice(0, 20).map(([key, value], idx) => (
            <div key={`${key}-${idx}`} className="grid grid-cols-[112px_1fr] border-b border-border-light last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0">
              <dt className="bg-surface-soft px-3 py-2 text-xs font-medium text-text-tertiary">{key}</dt>
              <dd className="px-3 py-2 text-sm text-text-primary">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

interface TranslatedRating {
  content: string;
  content_zh: string;
  time: string;
  star: number;
  sku_info?: string;
  images?: string[];
  user_name?: string;
}

interface SiteReview {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  is_mine?: boolean;
}

const REPORT_REASONS = ['스팸·광고', '욕설·비방·혐오 표현', '음란·선정적인 내용', '개인정보 노출', '상품과 관련 없는 내용', '기타 부적절한 내용'];

// 딸깍소싱 리뷰(사용자 작성 콘텐츠) 신고·작성자 차단 — App Store 가이드라인 1.2
function ReviewModerationActions({ review, productId }: { review: SiteReview; productId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'report' | 'block' | null>(null);
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [submitting, setSubmitting] = useState(false);

  if (review.is_mine) return null;

  const open = async (next: 'report' | 'block') => {
    const { data } = await createClient().auth.getUser();
    if (!data.user) {
      toast('로그인 후 이용할 수 있습니다');
      router.push(`/login?redirect=${encodeURIComponent(`/shop/${productId}`)}`);
      return;
    }
    setMode(next);
  };

  const submit = async () => {
    if (!mode) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/sourcing/reviews/${review.id}/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: mode === 'report' ? JSON.stringify({ reason }) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || '요청을 처리하지 못했습니다');
      toast.success(mode === 'report' ? '신고가 접수되었습니다. 운영팀이 24시간 이내에 확인합니다.' : '차단했습니다. 이 사용자의 리뷰가 더 이상 보이지 않습니다.');
      setMode(null);
      queryClient.setQueryData<{ reviews: SiteReview[] }>(['product-site-reviews', productId], (prev) =>
        prev ? { reviews: prev.reviews.filter((r) => r.id !== review.id) } : prev
      );
      queryClient.invalidateQueries({ queryKey: ['product-site-reviews'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '요청을 처리하지 못했습니다');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="ml-auto flex items-center gap-2 text-xs text-text-tertiary">
        <button type="button" onClick={() => open('report')} className="hover:text-text-primary underline-offset-2 hover:underline">
          신고
        </button>
        <span aria-hidden>·</span>
        <button type="button" onClick={() => open('block')} className="hover:text-text-primary underline-offset-2 hover:underline">
          차단
        </button>
      </div>
      <Modal isOpen={mode !== null} onClose={() => setMode(null)} title={mode === 'block' ? '작성자 차단' : '리뷰 신고'} size="sm">
        {mode === 'report' ? (
          <div className="space-y-2">
            <p className="text-sm text-text-secondary mb-3">신고 사유를 선택해 주세요. 신고된 리뷰는 바로 숨겨지고, 운영팀이 24시간 이내에 확인해 조치합니다.</p>
            {REPORT_REASONS.map((r) => (
              <label key={r} className="flex items-center gap-2 text-sm text-text-primary py-1">
                <input type="radio" name={`report-${review.id}`} checked={reason === r} onChange={() => setReason(r)} />
                {r}
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-text-secondary">이 리뷰 작성자를 차단할까요? 차단하면 이 사용자가 작성한 리뷰가 더 이상 보이지 않습니다.</p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setMode(null)} disabled={submitting}>
            취소
          </Button>
          <Button size="sm" onClick={submit} isLoading={submitting}>
            {mode === 'block' ? '차단하기' : '신고하기'}
          </Button>
        </div>
      </Modal>
    </>
  );
}

function useInView(rootMargin = '200px') {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (inView) return;
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setInView(true);
      },
      { rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView, rootMargin]);
  return { ref, inView };
}

function RatingsSection({ productId }: { productId: string }) {
  const [activeTab, setActiveTab] = useState<'1688' | 'site'>('1688');
  const [showAll1688, setShowAll1688] = useState(false);
  const [showAllSite, setShowAllSite] = useState(false);
  const { ref: sectionRef, inView } = useInView();

  const { data: ratingsData, isLoading: isLoading1688 } = useQuery<{ ratings: TranslatedRating[] }>({
    queryKey: ['product-ratings', productId],
    queryFn: async () => {
      const r = await fetch(`/api/sourcing/product/${productId}/ratings`);
      return r.json();
    },
    staleTime: 30 * 60 * 1000,
    enabled: inView,
  });

  const { data: siteData, isLoading: isLoadingSite } = useQuery<{ reviews: SiteReview[] }>({
    queryKey: ['product-site-reviews', productId],
    queryFn: async () => {
      const r = await fetch(`/api/sourcing/product/${productId}/site-reviews`);
      return r.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: inView,
  });

  const ratings = ratingsData?.ratings || [];
  const siteReviews = siteData?.reviews || [];

  const isLoading = activeTab === '1688' ? isLoading1688 : isLoadingSite;

  // 뷰포트 진입 전엔 sentinel만 두고 쿼리는 보류 — TMAPI/HF 호출 비용 절감
  if (!inView) {
    return <div ref={sectionRef} className="mt-8 min-h-[1px]" />;
  }

  if (!isLoading1688 && !isLoadingSite && ratings.length === 0 && siteReviews.length === 0) return null;

  const avg1688 = ratings.length
    ? (ratings.reduce((sum, r) => sum + r.star, 0) / ratings.length).toFixed(1)
    : null;
  const avgSite = siteReviews.length
    ? (siteReviews.reduce((sum, r) => sum + r.rating, 0) / siteReviews.length).toFixed(1)
    : null;

  const displayed1688 = showAll1688 ? ratings : ratings.slice(0, 3);
  const displayedSite = showAllSite ? siteReviews : siteReviews.slice(0, 3);

  return (
    <div className="mt-8">
      <div className="flex items-center gap-2 mb-3">
        <MessageSquare className="w-4 h-4 text-text-secondary" />
        <h2 className="text-base font-semibold text-text-primary">구매자 리뷰</h2>
      </div>

      {/* 탭 */}
      <div className="flex border-b border-border-light mb-0">
        <button
          onClick={() => setActiveTab('1688')}
          className={cn(
            'flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
            activeTab === '1688'
              ? 'border-primary text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary'
          )}
        >
          <span>🇨🇳</span>
          <span>1688 리뷰</span>
          {!isLoading1688 && ratings.length > 0 && (
            <span className={cn(
              'text-xs px-1.5 py-0.5 rounded-full',
              activeTab === '1688' ? 'bg-primary/10 text-primary' : 'bg-surface-soft text-text-tertiary'
            )}>
              {ratings.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('site')}
          className={cn(
            'flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px',
            activeTab === 'site'
              ? 'border-primary text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary'
          )}
        >
          <span>🇰🇷</span>
          <span>딸깍소싱 리뷰</span>
          {!isLoadingSite && siteReviews.length > 0 && (
            <span className={cn(
              'text-xs px-1.5 py-0.5 rounded-full',
              activeTab === 'site' ? 'bg-primary/10 text-primary' : 'bg-surface-soft text-text-tertiary'
            )}>
              {siteReviews.length}
            </span>
          )}
        </button>
      </div>

      <div className="border border-t-0 border-border-light rounded-b-[var(--radius-lg)] overflow-hidden bg-white">
        {isLoading ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            ))}
          </div>
        ) : activeTab === '1688' ? (
          ratings.length === 0 ? (
            <p className="p-6 text-sm text-text-tertiary text-center">1688 리뷰가 없습니다.</p>
          ) : (
            <div className="divide-y divide-border-light">
              {avg1688 && (
                <div className="px-4 py-3 flex items-center gap-1.5 bg-surface-soft">
                  <Star className="w-4 h-4 text-warning fill-warning" />
                  <span className="text-sm font-semibold text-text-primary">{avg1688}</span>
                  <span className="text-xs text-text-tertiary">/ 5.0 · {ratings.length}건</span>
                </div>
              )}
              {displayed1688.map((rating, i) => (
                <div key={i} className="p-4">
                  <div className="flex items-center gap-2 mb-1.5">
                    <div className="flex">
                      {Array.from({ length: 5 }).map((_, si) => (
                        <Star
                          key={si}
                          className={cn(
                            'w-3.5 h-3.5',
                            si < rating.star ? 'text-warning fill-warning' : 'text-border'
                          )}
                        />
                      ))}
                    </div>
                    {rating.user_name && (
                      <span className="text-xs text-text-tertiary">{rating.user_name}</span>
                    )}
                    {rating.time && (
                      <span className="text-xs text-text-tertiary">{rating.time.slice(0, 10)}</span>
                    )}
                  </div>
                  <p className="text-sm text-text-primary leading-relaxed">{rating.content}</p>
                  {rating.content_zh && rating.content !== rating.content_zh && (
                    <p className="text-xs text-text-tertiary mt-1">{rating.content_zh}</p>
                  )}
                  {rating.sku_info && (
                    <span className="inline-block mt-1.5 px-2 py-0.5 bg-surface-soft text-xs text-text-tertiary rounded-[var(--radius-sm)]">
                      {rating.sku_info}
                    </span>
                  )}
                  {rating.images && rating.images.length > 0 && (
                    <div className="flex gap-2 mt-2 overflow-x-auto">
                      {rating.images.map((img, imgIdx) => (
                        <img
                          key={imgIdx}
                          src={proxyImg(img)}
                          alt=""
                          className="w-16 h-16 rounded-[var(--radius-sm)] object-cover flex-shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {ratings.length > 3 && (
                <button
                  onClick={() => setShowAll1688(!showAll1688)}
                  className="w-full py-3 text-sm text-primary hover:bg-surface-soft transition-colors"
                >
                  {showAll1688 ? '접기' : `리뷰 ${ratings.length}건 전체 보기`}
                </button>
              )}
            </div>
          )
        ) : (
          siteReviews.length === 0 ? (
            <p className="p-6 text-sm text-text-tertiary text-center">딸깍소싱 리뷰가 없습니다.</p>
          ) : (
            <div className="divide-y divide-border-light">
              {avgSite && (
                <div className="px-4 py-3 flex items-center gap-1.5 bg-surface-soft">
                  <Star className="w-4 h-4 text-warning fill-warning" />
                  <span className="text-sm font-semibold text-text-primary">{avgSite}</span>
                  <span className="text-xs text-text-tertiary">/ 5.0 · {siteReviews.length}건</span>
                </div>
              )}
              {displayedSite.map((review) => (
                <div key={review.id} className="p-4">
                  <div className="flex items-center gap-2 mb-1.5">
                    <div className="flex">
                      {Array.from({ length: 5 }).map((_, si) => (
                        <Star
                          key={si}
                          className={cn(
                            'w-3.5 h-3.5',
                            si < review.rating ? 'text-warning fill-warning' : 'text-border'
                          )}
                        />
                      ))}
                    </div>
                    <span className="text-xs text-text-tertiary">
                      {new Date(review.created_at).toLocaleDateString('ko-KR')}
                    </span>
                    <ReviewModerationActions review={review} productId={productId} />
                  </div>
                  {review.comment && (
                    <p className="text-sm text-text-primary leading-relaxed">{review.comment}</p>
                  )}
                </div>
              ))}
              {siteReviews.length > 3 && (
                <button
                  onClick={() => setShowAllSite(!showAllSite)}
                  className="w-full py-3 text-sm text-primary hover:bg-surface-soft transition-colors"
                >
                  {showAllSite ? '접기' : `리뷰 ${siteReviews.length}건 전체 보기`}
                </button>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
}

function DetailSection({ productId }: { productId: string }) {
  const { ref: sectionRef, inView } = useInView();

  const { data, isLoading } = useQuery<{ html: string }>({
    queryKey: ['product-desc', productId],
    queryFn: async () => {
      const r = await fetch(`/api/sourcing/product-desc/${productId}`);
      return r.json();
    },
    staleTime: 15 * 60 * 1000,
    enabled: inView,
  });

  if (!inView) {
    return <div ref={sectionRef} className="mt-8 min-h-[1px]" />;
  }

  return (
    <div className="mt-8">
      <h2 className="text-base font-semibold text-text-primary mb-3">상세 정보</h2>
      <div className="border border-border-light rounded-[var(--radius-lg)] overflow-hidden bg-white">
        {isLoading ? (
          <div className="p-8 space-y-4">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : data?.html ? (
          <div
            className="p-4 overflow-x-auto [&_img]:max-w-full [&_img]:h-auto [&_img]:block [&_img]:mx-auto [&_table]:max-w-none"
            dangerouslySetInnerHTML={{ __html: data.html }}
          />
        ) : (
          <div className="p-8 text-center text-text-tertiary">
            상세 설명을 불러올 수 없습니다.
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 하단 고정 구매 바 높이만큼 본문을 띄우고, 고객센터 플로팅 버튼이 바를 가리지 않게
 * 전역 CSS 변수로 높이를 알린다 (SupportChatWidget 이 참조).
 */
function MobileActionBarSpacer() {
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(max-width: 767px)');
    const apply = () => root.style.setProperty('--mobile-action-bar-height', mq.matches ? '4rem' : '0px');
    apply();
    mq.addEventListener('change', apply);
    return () => {
      mq.removeEventListener('change', apply);
      root.style.removeProperty('--mobile-action-bar-height');
    };
  }, []);
  return <div className="md:hidden h-[calc(4rem+var(--safe-area-bottom))]" aria-hidden="true" />;
}
