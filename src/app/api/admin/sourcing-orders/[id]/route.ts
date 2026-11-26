import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import { getOrderStatusPush, sendPushToUser } from '@/lib/push';

const STATUSES = ['pending', 'paid', 'purchasing', 'shipping', 'delivered', 'cancelled'];

/** 관리자 주문 수정 (상태·운송장·메모). 상태가 바뀌면 고객 앱으로 푸시를 보낸다. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (!body || !STATUSES.includes(body.status)) {
    return NextResponse.json({ error: '잘못된 주문 상태입니다.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: current } = await admin
    .from('sourcing_orders')
    .select('status')
    .eq('id', id)
    .single();
  if (!current) return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });

  const { data: updated, error } = await admin
    .from('sourcing_orders')
    .update({
      status: body.status,
      tracking_number: typeof body.tracking_number === 'string' && body.tracking_number.trim() ? body.tracking_number.trim() : null,
      admin_note: typeof body.admin_note === 'string' && body.admin_note.trim() ? body.admin_note : null,
    })
    .eq('id', id)
    .select('id, user_id, order_number, status')
    .single();
  if (error || !updated) {
    return NextResponse.json({ error: error?.message || '업데이트 실패' }, { status: 500 });
  }

  let pushSent = 0;
  if (updated.status !== current.status) {
    const message = getOrderStatusPush(updated.status, updated.order_number);
    if (message) {
      const result = await sendPushToUser(updated.user_id, {
        ...message,
        url: `/sourcing-orders/${updated.id}`,
      });
      pushSent = result.sent;
    }
  }

  return NextResponse.json({ ok: true, pushSent });
}
