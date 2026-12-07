/**
 * 가격 변환 헬퍼 — UI 노출 정책상 "수수료" 단어와 12% 라는 숫자는 화면에서 가립니다.
 *
 * - toDdalkkakKrw: 카드/리스트/상세/장바구니에 노출되는 "딸깍 단가" (마진 포함). 사용자에겐 단일 단가로만 보임.
 * - toRawKrw: 백엔드 정산/주문 처리에서만 사용 (마진 미포함, 환율만 적용).
 */

export const MARGIN_RATE = 0.12;

export function toDdalkkakKrw(priceCny: number, exchangeRate: number): number {
  return Math.round(priceCny * exchangeRate * (1 + MARGIN_RATE));
}

export function toRawKrw(priceCny: number, exchangeRate: number): number {
  return Math.round(priceCny * exchangeRate);
}

/**
 * 표시되는 "딸깍 단가"에서 마진을 역으로 떼어 백엔드 정산용 raw KRW 값을 추정.
 * (mapper 가 이미 toDdalkkakKrw 로 만든 가격을 들고 있을 때 정산값이 필요한 경우 사용)
 */
export function ddalkkakKrwToRaw(ddalkkakKrw: number): number {
  return Math.round(ddalkkakKrw / (1 + MARGIN_RATE));
}

export interface TierPrice {
  begin_num: number;
  price_cny: number;
  price_krw: number;
}

/** 수량에 해당하는 구간 단가 (구간이 없거나 첫 구간 미만이면 undefined) */
export function getTierForQuantity<T extends { begin_num?: number }>(
  tiers: T[] | undefined,
  quantity: number
): T | undefined {
  if (!tiers?.length) return undefined;
  let match: T | undefined;
  // 단일가 상품은 TMAPI가 begin_num 없이 한 구간만 주기도 한다 — 1개부터로 본다
  for (const tier of [...tiers].sort((a, b) => (a.begin_num || 1) - (b.begin_num || 1))) {
    if (quantity >= (tier.begin_num || 1)) match = tier;
  }
  return match;
}

interface PricedProduct {
  price_cny: number;
  price_krw: number;
  skus: Array<{ sku_id: string; price_cny: number; price_krw: number }>;
  tier_prices?: TierPrice[];
}

/**
 * 상품·옵션·수량에 대한 단가. 화면(상세/장바구니)과 서버 주문 검증이 같은 규칙을 쓴다.
 * - 옵션마다 가격이 다르면 옵션 가격 (1688은 옵션별 가격과 수량 구간가를 함께 쓰지 않는다)
 * - 옵션 가격이 모두 같거나 옵션이 없으면 수량 구간가, 없으면 기본가
 */
export function getUnitPrice(
  product: PricedProduct,
  skuId: string | undefined,
  quantity: number
): { price_cny: number; price_krw: number } {
  const sku = skuId ? product.skus.find((s) => s.sku_id === skuId) : undefined;
  const skuPricesDiffer = new Set(product.skus.map((s) => s.price_cny)).size > 1;
  if (sku && skuPricesDiffer) return { price_cny: sku.price_cny, price_krw: sku.price_krw };

  const tier = getTierForQuantity(product.tier_prices, quantity);
  if (tier && tier.price_krw > 0) return { price_cny: tier.price_cny, price_krw: tier.price_krw };
  if (sku) return { price_cny: sku.price_cny, price_krw: sku.price_krw };
  return { price_cny: product.price_cny, price_krw: product.price_krw };
}
