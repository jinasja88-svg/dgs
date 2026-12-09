import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';

// POST /api/sourcing/reviews/[id]/block — 리뷰 작성자 차단. 작성자 ID는 클라이언트에 노출하지 않고 리뷰로 찾는다.
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 });

  const admin = createAdminClient();
  const { data: review } = await admin.from('sourcing_reviews').select('user_id').eq('id', id).maybeSingle();
  if (!review) return NextResponse.json({ error: '리뷰를 찾을 수 없습니다' }, { status: 404 });
  if (review.user_id === user.id) return NextResponse.json({ error: '본인은 차단할 수 없습니다' }, { status: 400 });

  const { error } = await admin
    .from('user_blocks')
    .upsert({ user_id: user.id, blocked_user_id: review.user_id }, { onConflict: 'user_id,blocked_user_id' });
  if (error) return NextResponse.json({ error: '차단하지 못했습니다' }, { status: 500 });

  return NextResponse.json({ ok: true });
}
