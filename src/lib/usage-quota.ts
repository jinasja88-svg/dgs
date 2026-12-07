import { createAdminClient } from '@/lib/supabase-admin';

export type QuotaFeature = 'image-search' | 'detail-generate';

// 기능별 사용자 1인당 일일 한도 (env로 조정 가능)
const DEFAULT_LIMITS: Record<QuotaFeature, number> = {
  'image-search': 50,
  'detail-generate': 10,
};

const ENV_KEYS: Record<QuotaFeature, string> = {
  'image-search': 'IMAGE_SEARCH_DAILY_LIMIT_PER_USER',
  'detail-generate': 'DETAIL_GENERATE_DAILY_LIMIT_PER_USER',
};

function getLimit(feature: QuotaFeature): number {
  const parsed = Number(process.env[ENV_KEYS[feature]]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_LIMITS[feature];
}

function getKstDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

// 테이블 미적용/일시 오류 시 최소 방어용 프로세스 메모리 카운터
const memoryUsage = new Map<string, number>();

/**
 * 사용자의 오늘 사용량을 1 올리고, 한도 이내면 true를 반환한다.
 * 유료 외부 API(TMAPI 이미지 검색, LLM 생성) 호출 직전에 사용.
 */
export async function consumeDailyQuota(userId: string, feature: QuotaFeature): Promise<boolean> {
  const limit = getLimit(feature);
  const today = getKstDate();
  const memKey = `${today}:${feature}:${userId}`;
  const memCount = memoryUsage.get(memKey) ?? 0;
  if (memCount >= limit) return false;
  memoryUsage.set(memKey, memCount + 1);

  try {
    // 읽고-쓰기 대신 DB에서 원자적으로 증가시켜 동시 요청으로 한도를 넘기지 못하게 한다
    const { data, error } = await createAdminClient().rpc('consume_user_quota', {
      p_user_id: userId,
      p_date: today,
      p_feature: feature,
      p_limit: limit,
    });
    if (!error && data === false) return false;
  } catch {
    // RPC 미적용 시 메모리 카운터만으로 동작
  }
  return true;
}
