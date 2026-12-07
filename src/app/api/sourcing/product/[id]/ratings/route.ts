import { NextResponse, type NextRequest } from 'next/server';
import { getTmapiClient, CACHE_TTL } from '@/lib/tmapi';
import { logApiCall } from '@/lib/api-logger';
import { translateBatch } from '@/lib/translation';
import { getCached, setCached, dedupe } from '@/lib/persistent-cache';
import { checkSourcingRateLimit } from '@/lib/rate-limit';
import { isValidProductId } from '@/lib/sourcing/product-id';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidProductId(id)) return NextResponse.json({ ratings: [] });

  const cacheKey = `tmapi:ratings:${id}`;
  const cached = await getCached<unknown>(cacheKey);
  if (cached) return NextResponse.json(cached);

  try {
    checkSourcingRateLimit(request);
    const client = getTmapiClient();
    const result = await dedupe(cacheKey, () => logApiCall('ratings', () => client.getItemRatings(id)));
    const rawRatings = result?.list ?? [];

    // 리뷰 본문을 단일 배치 호출로 번역 (캐시 히트는 자동 스킵)
    const feedbackTexts = rawRatings.map((r) => r.feedback ?? '');
    const translatedTexts = await translateBatch(feedbackTexts);

    const translated = rawRatings.map((r, i) => ({
      content: translatedTexts[i] || r.feedback,
      content_zh: r.feedback,
      star: Number(r.rate_star),
      time: r.feedback_date,
      sku_info: r.sku_map,
      images: r.images,
      user_name: r.user_nick,
    }));

    const response = { ratings: translated };
    await setCached(cacheKey, response, CACHE_TTL.RATINGS);
    return NextResponse.json(response);
  } catch (err) {
    console.error('Ratings error:', err);
    const stale = await getCached<unknown>(cacheKey, { allowStale: true });
    if (stale) return NextResponse.json(stale);
    return NextResponse.json({ ratings: [] });
  }
}
