import { createAdminClient } from '@/lib/supabase-admin';
import { LRUCache } from '@/lib/tmapi/cache';

const memoryCache = new LRUCache(500);

/**
 * allowStale: 만료된 행도 돌려준다. 유료 API 호출이 실패했을 때 마지막으로 성공한 값을 보여주는 용도.
 */
export async function getCached<T>(key: string, options: { allowStale?: boolean } = {}): Promise<T | null> {
  const memHit = memoryCache.get<T>(key);
  if (memHit !== null) return memHit;

  try {
    const supabase = createAdminClient();
    const { data } = await supabase
      .from('api_cache')
      .select('value, expires_at')
      .eq('cache_key', key)
      .single();

    if (!data) return null;
    const expiresMs = new Date(data.expires_at).getTime();
    if (expiresMs < Date.now()) return options.allowStale ? (data.value as T) : null;

    memoryCache.set(key, data.value, expiresMs - Date.now());
    return data.value as T;
  } catch {
    return null;
  }
}

export async function setCached<T>(key: string, value: T, ttlMs: number): Promise<void> {
  memoryCache.set(key, value, ttlMs);
  try {
    const supabase = createAdminClient();
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();
    await supabase
      .from('api_cache')
      .upsert({ cache_key: key, value, expires_at: expiresAt }, { onConflict: 'cache_key' });
  } catch {
    // L2 실패 시 L1만 사용
  }
}

// 같은 키의 동시 요청을 한 번의 실행으로 합친다 (캐시 미스가 겹칠 때 유료 호출 중복 방지)
const inflight = new Map<string, Promise<unknown>>();

export function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = fn().finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}
