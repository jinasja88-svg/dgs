import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import { isDomesticCarrier } from '@/lib/fulfillment';
import { sendPushToUser } from '@/lib/push';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 출고 신청 처리 (관리자).
 * body.fee_krw      → 운송비 견적. 결제 전에만 바꿀 수 있고, 넣으면 '결제 대기'가 되어 고객에게 푸시가 간다.
 * body.tracking_number (+ domestic_carrier) → 결제된 신청에 국내 운송장을 넣으면 '출고 완료'.
 * body.cancel = true → 결제 전 신청 취소.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  if (!UUID.test(id)) return NextResponse.json({ error: '출고 신청을 찾을 수 없습니다.' }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });

  const admin = createAdminClient();
  const { data: current } = await admin
    .from('stock_releases')
    .select('id, order_id, user_id, release_no, status, fee_krw, paid_at, tracking_number, sourcing_orders(order_number)')
    .eq('id', id)
    .maybeSingle();
  if (!current) return NextResponse.json({ error: '출고 신청을 찾을 수 없습니다.' }, { status: 404 });
  const orderNumber = (current.sourcing_orders as { order_number?: string } | null)?.order_number || '';

  const now = new Date().toISOString();
  const update: Record<string, unknown> = { updated_at: now };
  let push: { title: string; body: string } | null = null;

  if (body.cancel === true) {
    if (current.paid_at) {
      return NextResponse.json({ error: '결제된 출고 신청은 환불 처리를 먼저 한 뒤 상담으로 안내해 주세요. 여기서는 취소할 수 없습니다.' }, { status: 409 });
    }
    if (current.status === 'cancelled') return NextResponse.json({ success: true });
    update.status = 'cancelled';
    push = { title: '출고 신청이 취소되었습니다', body: `주문 ${orderNumber}의 ${current.release_no}차 출고 신청이 취소되었습니다. 수량은 보관 재고로 돌아갑니다.` };
  } else {
    if ('fee_krw' in body) {
      if (current.paid_at) return NextResponse.json({ error: '결제가 끝난 견적은 바꿀 수 없습니다.' }, { status: 409 });
      if (current.status === 'cancelled') return NextResponse.json({ error: '취소된 출고 신청입니다.' }, { status: 409 });
      const fee = Math.round(Number(body.fee_krw));
      if (!Number.isFinite(fee) || fee <= 0 || fee > 100_000_000) {
        return NextResponse.json({ error: '운송비 금액이 올바르지 않습니다.' }, { status: 400 });
      }
      if (fee !== current.fee_krw || current.status !== 'quoted') {
        update.fee_krw = fee;
        update.status = 'quoted';
        update.quoted_at = now;
        push = { title: '출고 운송비 견적이 나왔습니다', body: `주문 ${orderNumber}의 ${current.release_no}차 출고 운송비를 결제하시면 출고됩니다.` };
      }
    }
    if ('tracking_number' in body) {
      const tracking = typeof body.tracking_number === 'string' ? body.tracking_number.trim().slice(0, 60) : '';
      if (tracking) {
        if (!current.paid_at) return NextResponse.json({ error: '운송비가 결제된 뒤에 운송장을 넣을 수 있습니다.' }, { status: 409 });
        update.tracking_number = tracking;
        update.status = 'shipped';
        if (isDomesticCarrier(body.domestic_carrier)) update.domestic_carrier = body.domestic_carrier;
        if (tracking !== current.tracking_number) {
          push = { title: '보관 상품이 출고되었습니다', body: `주문 ${orderNumber}의 ${current.release_no}차 출고 운송장이 등록되었습니다.` };
        }
      }
    }
  }

  if (Object.keys(update).length === 1) return NextResponse.json({ success: true });

  const { data: updated, error } = await admin.from('stock_releases').update(update).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (push) {
    await sendPushToUser(current.user_id, { ...push, url: `/sourcing-orders/${current.order_id}` }).catch(() => {});
  }
  return NextResponse.json(updated);
}
