interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class LRUCache {
  private cache = new Map<string, CacheEntry<unknown>>();
  private maxSize: number;

  constructor(maxSize = 500) {
    this.maxSize = maxSize;
  }

  get<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    // Move to end (most recently used)
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // Remove oldest entry
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }

    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }
}

// TTL constants — TMAPI는 호출당 과금이라 길게 잡는다.
// 주문 시 가격 검증은 DETAIL 캐시 기준 + 허용 오차(3%)로 동작한다.
export const CACHE_TTL = {
  SEARCH: 6 * 60 * 60 * 1000,        // 6 hours (번역 포함 결과라 재생성 비용이 큼)
  DETAIL: 60 * 60 * 1000,            // 1 hour (가격·재고)
  DESCRIPTION: 24 * 60 * 60 * 1000,  // 24 hours (상세 설명 HTML은 거의 바뀌지 않음)
  IMAGE_SEARCH: 60 * 60 * 1000,      // 1 hour
  RATINGS: 24 * 60 * 60 * 1000,      // 24 hours
  NOT_FOUND: 60 * 60 * 1000, // 1h — 없는 상품 ID
} as const;
