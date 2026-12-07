import { NextResponse, type NextRequest } from 'next/server';
import { runKeywordSearch, parseSortOption } from '@/lib/sourcing/search';
import { checkSourcingRateLimit, RateLimitError } from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const keyword = searchParams.get('keyword') || '';
  const category = searchParams.get('category') || '';
  const page = parseInt(searchParams.get('page') || '1') || 1;
  const perPage = parseInt(searchParams.get('per_page') || '20') || 20;
  const sort = parseSortOption(searchParams.get('sort'));

  try {
    const responseBody = await runKeywordSearch(
      { keyword, category, page, perPage, sort },
      { beforeUpstream: () => checkSourcingRateLimit(request) }
    );
    return NextResponse.json(responseBody);
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    console.error('Search error:', err);
    return NextResponse.json({ error: '상품 검색 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 });
  }
}
