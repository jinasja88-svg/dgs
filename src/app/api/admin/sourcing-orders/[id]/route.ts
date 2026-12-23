import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import { getOrderStagePush, getOrderStatusPush, sendPushToUser } from '@/lib/push';
import { PROGRESS_OPTIONS, appendStageHistory, isDomesticCarrier, isShippingMethod } from '@/lib/fulfillment';

const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

/**
 * 관리자 주문 수정: 진행 단계(상태 + 세부 단계), 운송장, 파트너 주문서 번호, 검수 결과, 국제운송비 견적, 메모.
 * 단계가 바뀌면 고객 앱으로 푸시를 보낸다.
 *
 * body.progress 는 PROGRESS_OPTIONS 의 value (`paid`, `purchasing:warehouse_in` …).
 * 예전 클라이언트 호환을 위해 body.status 만 와도 받는다.
 */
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
  const option = PROGRESS_OPTIONS.find((o) => o.value === (body?.progress ?? body?.status));
  if (!body || !option) {
    return NextResponse.json({ error: '잘못된 진행 단계입니다.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: current } = await admin
    .from('sourcing_orders')
    .select('status, fulfillment_stage, stage_history, intl_shipping_fee, intl_quoted_at, intl_paid_at, tracking_number, customer_notice, stock_hold, stock_location')
    .eq('id', id)
    .single();
  if (!current) return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });

  // 국제운송비 견적: 결제가 끝난 뒤에는 금액을 바꾸지 않는다
  let intlFee: number | null = current.intl_shipping_fee;
  if ('intl_shipping_fee' in body && !current.intl_paid_at) {
    const raw = body.intl_shipping_fee;
    if (raw === null || raw === '') {
      intlFee = null;
    } else {
      const n = Math.round(Number(raw));
      if (!Number.isFinite(n) || n < 0 || n > 100_000_000) {
        return NextResponse.json({ error: '국제운송비 금액이 올바르지 않습니다.' }, { status: 400 });
      }
      intlFee = n;
    }
  }

  if (option.stage === 'quote_sent' && !(typeof intlFee === 'number' && intlFee > 0)) {
    return NextResponse.json({ error: '국제운송비 결제 대기로 바꾸려면 견적 금액을 먼저 입력해주세요.' }, { status: 400 });
  }
  if (option.stage === 'quote_paid' && !current.intl_paid_at && typeof intlFee === 'number' && intlFee > 0) {
    // 실제 결제 없이 '결제 완료'로 넘기는 것을 막는다. 계좌이체 등으로 따로 받았다면 견적 금액을 0으로 두고 넘긴다.
    return NextResponse.json(
      { error: '고객이 아직 국제운송비를 결제하지 않았습니다. 따로 입금받았다면 견적 금액을 비우고 저장해주세요.' },
      { status: 400 }
    );
  }

  const stageChanged = option.status !== current.status || (option.stage ?? null) !== (current.fulfillment_stage ?? null);
  const now = new Date().toISOString();

  const update: Record<string, unknown> = {
    status: option.status,
    fulfillment_stage: option.stage,
    tracking_number: text(body.tracking_number, 100),
    admin_note: typeof body.admin_note === 'string' && body.admin_note.trim() ? body.admin_note.slice(0, 4000) : null,
    intl_shipping_fee: intlFee,
  };
  if (stageChanged) update.stage_history = appendStageHistory(current.stage_history, option.value, now);
  // 견적 금액이 바뀌었거나 견적 단계로 처음 들어가면 결제 기한을 다시 센다
  if (option.stage === 'quote_sent' && (intlFee !== current.intl_shipping_fee || current.fulfillment_stage !== 'quote_sent' || !current.intl_quoted_at)) {
    update.intl_quoted_at = now;
  }
  if ('partner_order_no' in body) update.partner_order_no = text(body.partner_order_no, 100);
  if ('cn_tracking_number' in body) update.cn_tracking_number = text(body.cn_tracking_number, 200);
  if ('inspection_note' in body) update.inspection_note = text(body.inspection_note, 2000);
  if ('inspection_result' in body) {
    update.inspection_result = body.inspection_result === 'ok' || body.inspection_result === 'issue' ? body.inspection_result : null;
  }
  if ('shipping_method' in body && isShippingMethod(body.shipping_method)) update.shipping_method = body.shipping_method;
  if ('domestic_carrier' in body) update.domestic_carrier = isDomesticCarrier(body.domestic_carrier) ? body.domestic_carrier : null;
  if ('weight_kg' in body) {
    const w = Number(body.weight_kg);
    update.weight_kg = body.weight_kg !== null && body.weight_kg !== '' && Number.isFinite(w) && w > 0 && w < 100_000 ? w : null;
  }

  // 고객 안내: 내용이 바뀌면 시각을 새로 찍고 알림을 보낸다
  let noticeChanged = false;
  if ('customer_notice' in body) {
    const notice = text(body.customer_notice, 1000);
    noticeChanged = !!notice && notice !== (current.customer_notice ?? null);
    update.customer_notice = notice;
    if (noticeChanged) update.customer_notice_at = now;
    else if (!notice) update.customer_notice_at = null;
  }
  // 운송장은 출고 뒤 한 번 바뀔 수 있다 (대형·여러 상자). 바뀌면 고객에게 알린다
  const newTracking = update.tracking_number as string | null;
  const trackingChanged = !!current.tracking_number && !!newTracking && newTracking !== current.tracking_number;

  const { data: updated, error } = await admin
    .from('sourcing_orders')
    .update(update)
    .eq('id', id)
    .select('id, user_id, order_number, status, fulfillment_stage')
    .single();
  if (error || !updated) {
    return NextResponse.json({ error: error?.message || '업데이트 실패' }, { status: 500 });
  }

  let pushSent = 0;
  if (stageChanged) {
    const message =
      (current.stock_hold && current.stock_location !== 'kr' && option.stage === 'warehouse_in'
        ? { title: '물류센터 보관 시작', body: `주문 ${updated.order_number} 상품이 입고되어 보관 중입니다. 주문 상세에서 받을 수량만큼 출고를 신청해 주세요.` }
        : null) ||
      (current.stock_hold && current.stock_location === 'kr' && option.stage === 'kr_delivery'
        ? { title: '한국 창고 보관 시작', body: `주문 ${updated.order_number} 상품이 통관을 마치고 한국 창고에 들어왔습니다. 주문 상세에서 받을 수량만큼 출고를 신청해 주세요.` }
        : null) ||
      (option.stage && getOrderStagePush(option.stage, updated.order_number)) ||
      (option.status !== current.status ? getOrderStatusPush(updated.status, updated.order_number) : null);
    if (message) {
      const result = await sendPushToUser(updated.user_id, {
        ...message,
        url: `/sourcing-orders/${updated.id}`,
      });
      pushSent = result.sent;
    }
  }

  if (noticeChanged) {
    const result = await sendPushToUser(updated.user_id, {
      title: '주문 확인이 필요합니다',
      body: `주문 ${updated.order_number}에 안내가 등록되었습니다. 주문 상세에서 확인해 주세요.`,
      url: `/sourcing-orders/${updated.id}`,
    });
    pushSent += result.sent;
  } else if (trackingChanged) {
    const result = await sendPushToUser(updated.user_id, {
      title: '운송장 번호가 변경되었습니다',
      body: `주문 ${updated.order_number}의 국내 운송장 번호가 바뀌었습니다. 주문 상세에서 확인해 주세요.`,
      url: `/sourcing-orders/${updated.id}`,
    });
    pushSent += result.sent;
  }

  return NextResponse.json({ ok: true, pushSent });
}
