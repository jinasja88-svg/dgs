import { createAdminClient } from '@/lib/supabase-admin';

/** 한도 초과 시 던지는 오류 — 라우트에서 429로 변환한다 */
export class RateLimitError extends Error {
  constructor(message = '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.') {
    super(message);
    this.name = 'RateLimitError';
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return request.headers.get('x-real-ip') || forwarded?.split(',')[0]?.trim() || 'unknown';
}

// ─── IP별 슬라이딩 윈도우 (서버 인스턴스 메모리) ─────────────────
// 인스턴스마다 따로 세므로 정확한 한도는 아니다. 단일 IP의 폭주를 늦추는 1차 방어이고,
// 실제 비용 상한은 아래 일일 예산(DB, 원자적 증가)이 보장한다.
const hits = new Map<string, number[]>();
const MAX_TRACKED_KEYS = 5000;

export function checkIpRateLimit(
  request: Request,
  bucket: string,
  rules: Array<{ limit: number; windowMs: number }>
): void {
  const key = `${bucket}:${getClientIp(request)}`;
  const now = Date.now();
  const longest = Math.max(...rules.map((r) => r.windowMs));
  const recent = (hits.get(key) ?? []).filter((t) => now - t < longest);

  for (const rule of rules) {
    if (recent.filter((t) => now - t < rule.windowMs).length >= rule.limit) {
      hits.set(key, recent);
      throw new RateLimitError();
    }
  }

  recent.push(now);
  hits.delete(key);
  hits.set(key, recent);
  if (hits.size > MAX_TRACKED_KEYS) {
    const oldest = hits.keys().next().value;
    if (oldest) hits.delete(oldest);
  }
}

/** 로그인 없이 호출되는 유료 1688 조회(검색·상세·리뷰·설명)의 캐시 미스에 적용하는 IP 한도 */
export function checkSourcingRateLimit(request: Request): void {
  checkIpRateLimit(request, 'sourcing', [
    { limit: 30, windowMs: 60_000 },
    { limit: 300, windowMs: 60 * 60_000 },
  ]);
}

// ─── 일일 예산 (DB, 원자적 증가) ─────────────────────────────────
function getKstDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const memoryBudget = new Map<string, number>();

/**
 * 오늘의 사용량을 1 올리고 한도 이내면 true. 여러 인스턴스가 동시에 호출해도 한도를 넘지 않는다.
 * RPC가 없거나 일시 오류면 프로세스 메모리 카운터로만 방어한다.
 */
export async function consumeDailyBudget(key: string, limit: number): Promise<boolean> {
  if (limit < 0) return true;
  if (limit === 0) return false;

  const today = getKstDate();
  const memKey = `${today}:${key}`;
  const memCount = memoryBudget.get(memKey) ?? 0;
  if (memCount >= limit) return false;
  memoryBudget.set(memKey, memCount + 1);

  try {
    const { data, error } = await createAdminClient().rpc('consume_api_budget', {
      p_date: today,
      p_key: key,
      p_limit: limit,
    });
    if (!error && data === false) return false;
  } catch {
    // 메모리 카운터만으로 동작
  }
  return true;
}

/** TMAPI 전체 일일 호출 상한 (TMAPI_DAILY_LIMIT, 기본 2000, -1 무제한) */
export async function consumeTmapiBudget(): Promise<void> {
  const parsed = Number(process.env.TMAPI_DAILY_LIMIT);
  const limit = Number.isFinite(parsed) && process.env.TMAPI_DAILY_LIMIT ? Math.floor(parsed) : 2000;
  if (!(await consumeDailyBudget('tmapi', limit))) {
    throw new RateLimitError('오늘 상품 조회 한도에 도달했습니다. 잠시 후 다시 시도해주세요.');
  }
}

export { getKstDate };
