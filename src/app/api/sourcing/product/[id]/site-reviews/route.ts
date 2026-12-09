import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase-admin';
import { createServerSupabaseClient } from '@/lib/supabase-server';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const supabase = createAdminClient();

    // 로그인 사용자는 차단한 사용자의 리뷰를 보지 않는다
    const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
    let blocked: string[] = [];
    if (user) {
      const { data } = await supabase.from('user_blocks').select('blocked_user_id').eq('user_id', user.id);
      blocked = (data ?? []).map((b) => b.blocked_user_id);
    }

    // product_ids GIN 인덱스로 해당 상품 리뷰만 바로 조회. 신고로 숨겨진 리뷰는 제외.
    let query = supabase
      .from('sourcing_reviews')
      .select('id, rating, comment, created_at, user_id')
      .contains('product_ids', [id])
      .is('hidden_at', null)
      .order('created_at', { ascending: false })
      .limit(50);
    if (blocked.length) query = query.not('user_id', 'in', `(${blocked.join(',')})`);

    const { data: reviews, error: reviewsError } = await query;
    if (reviewsError) throw reviewsError;

    // 작성자 ID는 내보내지 않고, 본인 리뷰 여부만 알려준다(본인 리뷰에는 신고·차단 버튼을 숨김)
    return NextResponse.json({
      reviews: (reviews ?? []).map(({ user_id, ...r }) => ({ ...r, is_mine: !!user && user_id === user.id })),
    });
  } catch (err) {
    console.error('Site reviews error:', err);
    return NextResponse.json({ reviews: [] });
  }
}
