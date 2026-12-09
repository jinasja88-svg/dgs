import { TmapiClient } from './client';
import { CACHE_TTL } from './cache';
import { logApiCall } from '@/lib/api-logger';
import { getCached, setCached } from '@/lib/persistent-cache';
import { TmapiError, TmapiNotFoundError } from './errors';
import type { TmapiItemDetail } from './types';

export { TmapiClient } from './client';
export { LRUCache, CACHE_TTL } from './cache';
export { TmapiError, TmapiRateLimitError, TmapiAuthError, TmapiNotFoundError } from './errors';
export {
  mapSearchItemToSourcingProduct,
  mapItemDetailToSourcingProduct,
  mapImageSearchItemToSourcingProduct,
} from './mapper';
export type * from './types';

// Singleton instances
let clientInstance: TmapiClient | null = null;

export function getTmapiClient(): TmapiClient {
  if (!clientInstance) {
    const token = process.env.TMAPI_API_TOKEN;
    if (!token) {
      throw new Error('TMAPI_API_TOKEN is not set');
    }
    clientInstance = new TmapiClient(token);
  }
  return clientInstance;
}

/**
 * 동일 (item_id, language) 동시 요청을 1번의 TMAPI 호출로 합쳐 비용 절감.
 * 영구 캐시(api_cache) → 인메모리 → in-flight dedupe → TMAPI 순으로 조회.
 */
const inflightItemDetail = new Map<string, Promise<TmapiItemDetail>>();

export async function getCachedItemDetail(
  itemId: string,
  language: string = 'ko'
): Promise<TmapiItemDetail> {
  const cacheKey = `tmapi:detail-raw:${itemId}:${language}`;

  const cached = await getCached<TmapiItemDetail>(cacheKey);
  if (cached) return cached;

  // 없는 상품으로 확인된 ID는 한동안 다시 조회하지 않는다 (같은 죽은 링크로 유료 호출이 반복되는 것 방지)
  const missKey = `tmapi:detail-miss:${itemId}`;
  if (await getCached<boolean>(missKey)) throw new TmapiNotFoundError();

  const existing = inflightItemDetail.get(cacheKey);
  if (existing) return existing;

  const client = getTmapiClient();
  const promise = logApiCall('product', () => client.getItemDetail(itemId, language))
    .then(async (detail) => {
      if (!detail || !detail.item_id) throw new TmapiNotFoundError();
      await setCached(cacheKey, detail, CACHE_TTL.DETAIL);
      return detail;
    })
    .catch(async (err) => {
      // 요청 자체가 잘못됐거나 상품이 없다는 응답(4xx)만 기억한다 — 시간 초과·한도·인증 오류는 다시 시도할 수 있어야 한다
      const status = err instanceof TmapiError ? err.statusCode : 0;
      const isMiss = err instanceof TmapiNotFoundError || [400, 404, 410].includes(status);
      if (isMiss) {
        await setCached(missKey, true, CACHE_TTL.NOT_FOUND);
        throw new TmapiNotFoundError();
      }
      throw err;
    })
    .finally(() => {
      inflightItemDetail.delete(cacheKey);
    });

  inflightItemDetail.set(cacheKey, promise);
  return promise;
}
