import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase-admin';
import { createServerSupabaseClient } from '@/lib/supabase-server';

export async function GET() {
  // 셀러 분석 데이터는 회원 전용 — 로그인 없이 대량 수집하지 못하게 한다
  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 });

  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from('coupang_products')
    .select('category_l1')
    .order('category_l1');

  if (error) {
    console.error('Coupang categories error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // 중복 제거
  const unique = [...new Set((data || []).map((d) => d.category_l1).filter(Boolean))];
  return NextResponse.json({ categories: unique });
}
