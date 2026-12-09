import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';

// POST /api/sourcing/reviews/[id]/report — 리뷰 신고. 신고된 리뷰는 운영자 확인 전까지 즉시 숨긴다.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 });

  let reason = '';
  try {
    reason = String((await request.json())?.reason ?? '').trim();
  } catch {}
  if (!reason || reason.length > 500) {
    return NextResponse.json({ error: '신고 사유를 선택해 주세요' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: review } = await admin.from('sourcing_reviews').select('id, user_id').eq('id', id).maybeSingle();
  if (!review) return NextResponse.json({ error: '리뷰를 찾을 수 없습니다' }, { status: 404 });
  if (review.user_id === user.id) return NextResponse.json({ error: '본인 리뷰는 신고할 수 없습니다' }, { status: 400 });

  const { error } = await admin
    .from('review_reports')
    .upsert({ review_id: id, reporter_id: user.id, reason }, { onConflict: 'review_id,reporter_id' });
  if (error) return NextResponse.json({ error: '신고를 접수하지 못했습니다' }, { status: 500 });

  await admin.from('sourcing_reviews').update({ hidden_at: new Date().toISOString() }).eq('id', id).is('hidden_at', null);

  return NextResponse.json({ ok: true });
}
