import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase-admin';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { checkIpRateLimit, RateLimitError } from '@/lib/rate-limit';
import type { CoupangSortKey } from '@/lib/coupang/types';

const SORT_COLUMNS: Record<CoupangSortKey, string> = {
  view_count: 'view_count',
  estimated_monthly_sales: 'estimated_monthly_sales',
  estimated_monthly_revenue: 'estimated_monthly_revenue',
  price: 'price',
  review_count: 'review_count',
  buy_count: 'buy_count',
  conversion_rate: 'conversion_rate',
  product_name: 'product_name',
};

// PostgREST like/ilike 패턴에서 특수문자 이스케이프 (%, _, \)
function escapeLike(s: string): string {
  return s.replace(/([\\%_])/g, '\\$1');
}

export async function GET(request: NextRequest) {
  // 셀러 분석 데이터는 회원 전용 — 로그인 없이 대량 수집하지 못하게 한다
  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 });

  // 계정 하나로 긁어가는 것도 늦춘다
  try {
    checkIpRateLimit(request, 'coupang', [
      { limit: 60, windowMs: 60_000 },
      { limit: 600, windowMs: 60 * 60_000 },
    ]);
  } catch (err) {
    if (err instanceof RateLimitError) return NextResponse.json({ error: err.message }, { status: 429 });
    throw err;
  }

  const sp = request.nextUrl.searchParams;

  const keyword = sp.get('keyword')?.trim() || '';
  const category = sp.get('category') || '';
  const categoryPath = sp.get('category_path')?.trim() || '';
  const excludeCats = (sp.get('exclude_cats') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const minPrice = parseInt(sp.get('min_price') || '0') || 0;
  const maxPrice = parseInt(sp.get('max_price') || '0') || 0;
  const minViews = parseInt(sp.get('min_views') || '0') || 0;
  const minSales = parseInt(sp.get('min_sales') || '0') || 0;
  const maxReviews = parseInt(sp.get('max_reviews') || '0') || 0;
  const excludeBrands = sp.get('exclude_brands') !== 'false';
  const sortKey = (sp.get('sort') || 'view_count') as CoupangSortKey;
  const order = sp.get('order') === 'asc' ? true : false; // ascending = true
  const page = Math.max(1, parseInt(sp.get('page') || '1'));
  const perPage = Math.min(100, Math.max(1, parseInt(sp.get('per_page') || '50')));

  const supabase = createAdminClient();

  // 기본 쿼리
  let query = supabase
    .from('coupang_products')
    .select('*', { count: 'exact' });

  // 키워드 검색
  // .or() 필터 문법(쉼표·괄호)으로 조건을 주입하지 못하도록 해당 문자를 제거하고 LIKE 와일드카드는 이스케이프
  const safeKeyword = escapeLike(keyword.replace(/[,()"]/g, ' ').trim());
  if (safeKeyword) {
    query = query.or(
      `product_name.ilike.%${safeKeyword}%,main_keyword.ilike.%${safeKeyword}%,sub_keyword1.ilike.%${safeKeyword}%,sub_keyword2.ilike.%${safeKeyword}%`
    );
  }

  // 카테고리 필터 — 전체 경로 prefix 매칭 (캐스케이드 셀렉터). category_path 우선.
  if (categoryPath) {
    query = query.ilike('category', `${escapeLike(categoryPath)}%`);
  } else if (category) {
    // 하위호환: 대분류(category_l1) 정확 일치
    query = query.eq('category_l1', category);
  }

  // 카테고리 제외 (대분류/중분류 기준). category_l2 는 null 가능 →
  // NOT IN 의 null 함정을 피하려 "is null OR not in" 으로 처리.
  if (excludeCats.length > 0) {
    const quoted = excludeCats.map((c) => `"${c.replace(/"/g, '')}"`).join(',');
    query = query
      .not('category_l1', 'in', `(${quoted})`)
      .or(`category_l2.is.null,category_l2.not.in.(${quoted})`);
  }

  // 가격 필터
  if (minPrice > 0) query = query.gte('price', minPrice);
  if (maxPrice > 0) query = query.lte('price', maxPrice);

  // 조회수 / 판매량 필터
  if (minViews > 0) query = query.gte('view_count', minViews);
  if (minSales > 0) query = query.gte('estimated_monthly_sales', minSales);

  // 최대 리뷰수 (포화 상품 제외)
  if (maxReviews > 0) query = query.lte('review_count', maxReviews);

  // 대기업 브랜드 제외
  if (excludeBrands) {
    query = query.eq('is_excluded_brand', false);
  }

  // 정렬
  const sortColumn = SORT_COLUMNS[sortKey] || 'view_count';
  query = query.order(sortColumn, { ascending: order, nullsFirst: false });

  // 페��지네이션
  const from = (page - 1) * perPage;
  query = query.range(from, from + perPage - 1);

  const { data, count, error } = await query;

  if (error) {
    console.error('Coupang products query error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    data: data || [],
    total: count || 0,
    page,
    per_page: perPage,
    total_pages: Math.ceil((count || 0) / perPage),
  });
}
