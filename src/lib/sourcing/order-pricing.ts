import { mapItemDetailToSourcingProduct, getCachedItemDetail } from '@/lib/tmapi';
import { getExchangeRate } from '@/lib/exchange-rate';
import { getCached } from '@/lib/persistent-cache';
import { getUnitPrice } from '@/lib/sourcing/pricing';
import type { SourcingProduct } from '@/types';

// 장바구니 담은 뒤 환율이 조금 변해도 정상 주문이 막히지 않도록 허용하는 하락폭
const PRICE_TOLERANCE = 0.03;

export interface OrderItemInput {
  product_id: string;
  sku_id?: string;
  sku_name?: string;
  quantity: number;
  price_cny: number;
  price_krw: number;
}

export class OrderPriceError extends Error {}

/** 공급자 실적 집계 키: 번역 전 판매자명 (없으면 번역된 이름) */
export function sellerKey(seller: SourcingProduct['seller']): string {
  return (seller?.name_zh || seller?.name || '').trim().slice(0, 200);
}

async function loadProduct(productId: string): Promise<SourcingProduct> {
  // 상세 페이지가 이미 만들어 둔 캐시를 우선 사용 (번역 비용 없음)
  const cached = await getCached<SourcingProduct>(`tmapi:product:${productId}`);
  if (cached) return cached;
  const [exchangeRate, detail] = await Promise.all([
    getExchangeRate(),
    getCachedItemDetail(productId, 'ko'),
  ]);
  return mapItemDetailToSourcingProduct(detail, exchangeRate);
}

/**
 * 클라이언트가 보낸 주문 항목을 1688 원장과 대조하고, 저장용 값(옵션명·제목)을 원장 기준으로 채워 돌려준다.
 * - 옵션이 있는 상품은 실제 존재하는 sku_id가 필수
 * - 최소 주문 수량 미만이면 거절
 * - 단가 하한은 그 옵션·수량의 원장 단가 (구간가 포함). 하한보다 (허용 오차 이상) 싸면 거절
 * - 원장 가격을 확인할 수 없으면 거절 (fail closed)
 */
export async function verifyOrderItemPrices<T extends OrderItemInput>(items: T[]): Promise<T[]> {
  const productIds = [...new Set(items.map((i) => i.product_id))];
  const products = new Map<string, SourcingProduct>();
  await Promise.all(
    productIds.map(async (id) => {
      try {
        products.set(id, await loadProduct(id));
      } catch {
        throw new OrderPriceError('상품 가격을 확인할 수 없습니다. 잠시 후 다시 시도해주세요.');
      }
    })
  );

  return items.map((item) => {
    const product = products.get(item.product_id)!;
    const sku = item.sku_id ? product.skus.find((s) => s.sku_id === item.sku_id) : undefined;

    if (product.skus.length > 0 && !sku) {
      throw new OrderPriceError('상품 옵션 정보가 변경되었습니다. 상품 페이지에서 옵션을 다시 선택해주세요.');
    }
    const minOrder = product.min_order || 1;
    if (item.quantity < minOrder) {
      throw new OrderPriceError(`최소 주문 수량은 ${minOrder}개입니다. 수량을 확인해주세요.`);
    }

    const floor = getUnitPrice(product, sku?.sku_id, item.quantity).price_krw;
    if (!Number.isFinite(floor) || floor <= 0) {
      throw new OrderPriceError('상품 가격을 확인할 수 없습니다. 잠시 후 다시 시도해주세요.');
    }
    if (item.price_krw < floor * (1 - PRICE_TOLERANCE)) {
      throw new OrderPriceError('상품 가격이 변경되었습니다. 장바구니를 새로고침한 뒤 다시 주문해주세요.');
    }

    return {
      ...item,
      sku_id: sku?.sku_id,
      sku_name: sku?.name,
      title: product.title || (item as { title?: string }).title,
      // 공급자 실적 집계(get_seller_stats)용 — 번역 전 판매자명을 키로 쓴다
      seller_id: sellerKey(product.seller) || undefined,
      seller_name: product.seller?.name || undefined,
    };
  });
}
