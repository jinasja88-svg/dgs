/**
 * 키워드 검색 코어 — 라이브 검색 라우트와 번역 프리웜이 공유한다.
 *
 * 동일한 캐시 키/번역 파이프라인을 쓰게 하여 프리웜이 라이브 요청과
 * 정확히 같은 결과를 예열하도록 보장한다(캐시 키 드리프트 방지).
 */

import { getTmapiClient, CACHE_TTL, mapSearchItemToSourcingProduct } from '@/lib/tmapi';
import { getExchangeRate } from '@/lib/exchange-rate';
import { logApiCall } from '@/lib/api-logger';
import { translateProducts } from '@/lib/translation';
import { getCached, setCached, dedupe } from '@/lib/persistent-cache';
import type { SourcingProduct } from '@/types';
import type { SortOption } from './filters';

export type { SortOption };

/** 한국어 카테고리 → 1688 검색용 중국어 키워드 */
export const CATEGORY_KEYWORD_MAP: Record<string, string> = {
  '의류/패션': '服装',
  '전자기기': '电子产品',
  '가정/생활': '家居用品',
  '뷰티/미용': '美妆',
  '식품/건강': '食品保健',
  '스포츠/레저': '运动户外',
  '자동차/오토바이': '汽车用品',
  '완구/취미': '玩具',
  '사무/문구': '办公文具',
  '반려동물': '宠物用品',
};

/** TMAPI에 전달할 sort 파라미터 매핑 */
function getTmapiSort(sort: SortOption): 'default' | 'sales' | 'price_up' | 'price_down' {
  if (sort === 'sales' || sort === 'price_up' || sort === 'price_down') return sort;
  return 'default';
}

/** 판매자 품질 복합 점수 (0~1). 지표가 전혀 없으면 -1 반환하여 원래 순서 유지 */
function sellerQualityScore(product: SourcingProduct, maxSales: number): number {
  const s = product.seller;
  if (!s) return -1;
  const hasAny = s.rating != null || s.repurchase_rate != null || s.is_super_factory || s.sales_90d != null;
  if (!hasAny) return -1;

  const ratingNorm = s.rating ? Math.min(s.rating / 5, 1) : 0;
  const repurchaseNorm = s.repurchase_rate ? Math.min(s.repurchase_rate / 100, 1) : 0;
  const factoryBonus = s.is_super_factory ? 1 : 0;
  const salesNorm = s.sales_90d && maxSales > 0 ? Math.min(s.sales_90d / maxSales, 1) : 0;

  return ratingNorm * 0.4 + repurchaseNorm * 0.3 + factoryBonus * 0.2 + salesNorm * 0.1;
}

/** 후처리 정렬 적용 — 모든 정렬 옵션에서 표시 데이터 기준으로 재정렬 */
function applyPostSort(products: SourcingProduct[], sort: SortOption): void {
  if (sort === 'recommend') {
    const maxSales = Math.max(...products.map((p) => p.seller?.sales_90d ?? 0), 1);
    products.sort((a, b) => sellerQualityScore(b, maxSales) - sellerQualityScore(a, maxSales));
  } else if (sort === 'rating') {
    products.sort((a, b) => {
      const ra = a.seller?.rating;
      const rb = b.seller?.rating;
      if (ra == null && rb == null) return 0;
      if (ra == null) return 1;
      if (rb == null) return -1;
      return rb - ra;
    });
  } else if (sort === 'repurchase') {
    products.sort((a, b) => {
      const ra = a.seller?.repurchase_rate;
      const rb = b.seller?.repurchase_rate;
      if (ra == null && rb == null) return 0;
      if (ra == null) return 1;
      if (rb == null) return -1;
      return rb - ra;
    });
  } else if (sort === 'price_up') {
    products.sort((a, b) => a.price_cny - b.price_cny);
  } else if (sort === 'price_down') {
    products.sort((a, b) => b.price_cny - a.price_cny);
  }
  // sales는 TMAPI 서버 정렬만으로 충분
}

export interface KeywordSearchParams {
  keyword?: string;
  category?: string;
  page?: number;
  perPage?: number;
  sort?: SortOption;
}

export interface KeywordSearchResponse {
  data: SourcingProduct[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

const SORT_OPTIONS: SortOption[] = ['recommend', 'sales', 'price_up', 'price_down', 'rating', 'repurchase'];

export function parseSortOption(value: string | null | undefined): SortOption {
  return SORT_OPTIONS.includes(value as SortOption) ? (value as SortOption) : 'recommend';
}

export interface KeywordSearchHooks {
  /** 캐시에 없어 유료 TMAPI 호출이 필요할 때 호출 직전에 실행된다 (호출 제한 등). 던지면 검색이 중단된다. */
  beforeUpstream?: () => void | Promise<void>;
}

/**
 * 키워드/카테고리 검색을 실행한다(캐시 확인 → TMAPI → 번역 → 캐시 저장 → 후처리 정렬).
 * 라이브 검색 라우트와 프리웜 작업이 동일하게 호출한다.
 *
 * 캐시는 TMAPI에 실제로 보내는 값(키워드·페이지·정렬)으로만 구분한다. 추천/평점/재구매율 정렬은
 * TMAPI에 같은 요청을 보내므로 한 번 받은 결과를 공유하고, 화면용 재정렬만 매번 적용한다.
 */
export async function runKeywordSearch(
  params: KeywordSearchParams,
  hooks: KeywordSearchHooks = {}
): Promise<KeywordSearchResponse> {
  const keyword = (params.keyword?.trim() || '').slice(0, 100);
  const category = params.category || '';
  const page = Math.min(Math.max(Math.floor(params.page ?? 1) || 1, 1), 100);
  const perPage = Math.min(Math.max(Math.floor(params.perPage ?? 20) || 20, 1), 20);
  const sort: SortOption = parseSortOption(params.sort);

  // 검색 키워드 조합 (한국어 그대로 TMAPI에 전달)
  let searchKeyword = keyword;
  if (category && CATEGORY_KEYWORD_MAP[category]) {
    const catKeyword = CATEGORY_KEYWORD_MAP[category];
    searchKeyword = searchKeyword ? `${searchKeyword} ${catKeyword}` : catKeyword;
  }
  // 키워드·카테고리 모두 없으면 인기 상품 우선 정렬
  const isDefaultSearch = !searchKeyword;
  if (isDefaultSearch) {
    searchKeyword = '热销产品';
  }

  const tmapiSort = (isDefaultSearch && sort === 'recommend') ? 'sales' : getTmapiSort(sort);
  const cacheKey = `tmapi:search:v2:${searchKeyword}:${page}:${perPage}:${tmapiSort}`;

  const finalize = (body: KeywordSearchResponse): KeywordSearchResponse => {
    const products = body.data.map((p) => (category ? { ...p, category } : { ...p }));
    applyPostSort(products, sort);
    return { ...body, data: products };
  };

  const cached = await getCached<KeywordSearchResponse>(cacheKey);
  if (cached) return finalize(cached);

  try {
    const fresh = await dedupe(cacheKey, async () => {
      await hooks.beforeUpstream?.();
      const client = getTmapiClient();

      // 환율 조회 + TMAPI 검색 병렬 실행
      const [exchangeRate, result] = await Promise.all([
        getExchangeRate(),
        logApiCall('search', () =>
          client.searchByKeyword({ keyword: searchKeyword, page, page_size: perPage, sort: tmapiSort })
        ),
      ]);

      // 타이틀 번역 (SKU 제외)
      const products = await translateProducts(
        result.items.map((item) => mapSearchItemToSourcingProduct(item, exchangeRate)),
        { skipSkus: true }
      );

      const total = result.total_count || products.length;
      const responseBody: KeywordSearchResponse = {
        data: products,
        total,
        page,
        per_page: perPage,
        total_pages: Math.ceil(total / perPage),
      };
      await setCached(cacheKey, responseBody, CACHE_TTL.SEARCH);
      return responseBody;
    });
    return finalize(fresh);
  } catch (err) {
    // TMAPI 장애·한도 초과 시 만료된 캐시라도 있으면 그것을 보여준다
    const stale = await getCached<KeywordSearchResponse>(cacheKey, { allowStale: true });
    if (stale) return finalize(stale);
    throw err;
  }
}
