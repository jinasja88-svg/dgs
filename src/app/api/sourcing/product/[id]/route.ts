import { NextResponse, type NextRequest } from 'next/server';
import { CACHE_TTL, mapItemDetailToSourcingProduct, getCachedItemDetail, TmapiNotFoundError } from '@/lib/tmapi';
import { getExchangeRate } from '@/lib/exchange-rate';
import { getCached, setCached } from '@/lib/persistent-cache';
import { translateProducts } from '@/lib/translation';
import { checkSourcingRateLimit, RateLimitError } from '@/lib/rate-limit';
import { isValidProductId } from '@/lib/sourcing/product-id';
import type { SourcingProduct } from '@/types';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidProductId(id)) {
    return NextResponse.json({ error: '상품을 찾을 수 없습니다' }, { status: 404 });
  }

  const cacheKey = `tmapi:product:${id}`;
  const cached = await getCached<SourcingProduct>(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  try {
    checkSourcingRateLimit(request);
    // 환율 + TMAPI 상세(한국어) 병렬 실행. detail-raw 캐시는 product-desc와 공유됨.
    const [exchangeRate, detail] = await Promise.all([
      getExchangeRate(),
      getCachedItemDetail(id, 'ko'),
    ]);

    const mapped = mapItemDetailToSourcingProduct(detail, exchangeRate);
    const [product] = await translateProducts([mapped]);

    await setCached(cacheKey, product, CACHE_TTL.DETAIL);

    return NextResponse.json(product);
  } catch (err) {
    // 1688에서 내려간 상품 — 예전 캐시를 보여주면 주문할 수 없는 상품이 살아 있는 것처럼 보인다
    if (err instanceof TmapiNotFoundError) {
      return NextResponse.json({ error: '판매가 종료되었거나 찾을 수 없는 상품입니다' }, { status: 404 });
    }
    // TMAPI 장애·한도 초과 시 만료된 캐시라도 있으면 그것을 보여준다
    const stale = await getCached<SourcingProduct>(cacheKey, { allowStale: true });
    if (stale) return NextResponse.json(stale);
    if (err instanceof RateLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    console.error('Product detail error:', err);
    return NextResponse.json({ error: '상품 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 });
  }
}
