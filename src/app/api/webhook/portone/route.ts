import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase-admin';
import { getPortonePayment, isAcceptedPortoneChannel, portoneMethodLabel, verifyPortoneWebhook } from '@/lib/portone';
import { parseIntlPaymentId } from '@/lib/fulfillment';
import { confirmIntlPayment } from '@/lib/intl-payment';
import { parseReleasePaymentId } from '@/lib/stock-release';
import { confirmReleasePayment } from '@/lib/release-payment';
import { sendPushToAdmins } from '@/lib/push';

/**
 * 포트원 V2 웹훅 — 결제 상태 동기화의 최종 안전망.
 * (브라우저 confirm이 유실돼도 웹훅으로 주문 상태가 맞춰진다)
 *
 * 1) Standard Webhooks 서명 검증 (PORTONE_WEBHOOK_SECRET)
 * 2) 웹훅 페이로드는 신뢰하지 않고 포트원 단건조회로 재확인
 * 3) sourcing_orders 상태 업데이트 (paid / cancelled)
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  const verified = verifyPortoneWebhook(rawBody, {
    id: request.headers.get('webhook-id'),
    timestamp: request.headers.get('webhook-timestamp'),
    signature: request.headers.get('webhook-signature'),
  });
  if (!verified) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  }

  let event: { type?: string; data?: { paymentId?: string } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'invalid body' }, { status: 400 });
  }

  const paymentId = event.data?.paymentId;
  const type = event.type ?? '';
  // 결제 상태 변화 이벤트만 처리 (Transaction.Paid, Transaction.Cancelled 등)
  if (!paymentId || !type.startsWith('Transaction.')) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  // 웹훅 내용은 신뢰하지 않는다 — 포트원 원장 재조회
  const payment = await getPortonePayment(paymentId);
  if (!payment) {
    // 일시 오류일 수 있으므로 5xx로 응답해 포트원이 재시도하게 한다
    return NextResponse.json({ error: 'lookup failed' }, { status: 502 });
  }

  // 국제운송비(견적) 추가 결제 — 취소·환불은 자동 처리하지 않고 관리자가 직접 확인한다
  const intlOrderNumber = parseIntlPaymentId(paymentId);
  if (intlOrderNumber) {
    if (payment.status !== 'PAID') return NextResponse.json({ ok: true, skipped: true });
    const result = await confirmIntlPayment(intlOrderNumber, payment);
    if (!result.ok && result.status >= 500) {
      return NextResponse.json({ error: 'update failed' }, { status: 500 });
    }
    return NextResponse.json(result.ok ? { ok: true } : { ok: true, flagged: result.flagged ?? 'rejected' });
  }

  // 보관 재고 출고분 운송비 결제 — 국제운송비와 같게 처리한다
  const releaseRef = parseReleasePaymentId(paymentId);
  if (releaseRef) {
    if (payment.status !== 'PAID') return NextResponse.json({ ok: true, skipped: true });
    const result = await confirmReleasePayment(releaseRef.orderNumber, releaseRef.releaseNo, payment);
    if (!result.ok && result.status >= 500) {
      return NextResponse.json({ error: 'update failed' }, { status: 500 });
    }
    return NextResponse.json(result.ok ? { ok: true } : { ok: true, flagged: result.flagged ?? 'rejected' });
  }

  const supabase = createAdminClient();
  const { data: order } = await supabase
    .from('sourcing_orders')
    .select('id, status, total_krw, service_fee, shipping_fee')
    .eq('order_number', paymentId)
    .single();

  if (!order) {
    // 우리 주문이 아님 (다른 시스템 결제 등) — 정상 응답으로 재시도 중단
    return NextResponse.json({ ok: true, skipped: true });
  }

  if (payment.status === 'PAID' && order.status === 'pending') {
    if (!isAcceptedPortoneChannel(payment)) {
      console.error(`[webhook/portone] test-channel payment ignored: order=${paymentId}`);
      return NextResponse.json({ ok: true, flagged: 'test_channel' });
    }
    const expectedAmount =
      (order.total_krw ?? 0) + (order.shipping_fee ?? 0) + (order.service_fee ?? 0);
    if (payment.amount.total !== expectedAmount || payment.currency !== 'KRW') {
      console.error(
        `[webhook/portone] amount mismatch: order=${paymentId} expected=${expectedAmount} paid=${payment.amount.total} ${payment.currency}`
      );
      // 금액 불일치는 자동 확정하지 않고 관리자 확인 대상으로 남긴다
      return NextResponse.json({ ok: true, flagged: 'amount_mismatch' });
    }

    const { data: confirmed } = await supabase
      .from('sourcing_orders')
      .update({
        status: 'paid',
        payment_key: payment.transactionId || paymentId,
        payment_method: portoneMethodLabel(payment),
      })
      .eq('id', order.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (confirmed) {
      await sendPushToAdmins({
        title: '새 주문이 결제되었습니다',
        body: `주문 ${paymentId} — 주문서를 내보내 발주해 주세요.`,
        url: `/admin/sourcing-orders?q=${encodeURIComponent(paymentId)}`,
      }).catch(() => {});
    }
  } else if (payment.status === 'CANCELLED' && order.status === 'paid') {
    // 부분 취소(PARTIAL_CANCELLED)는 주문 전체를 취소하지 않는다 — 관리자가 직접 처리
    await supabase
      .from('sourcing_orders')
      .update({ status: 'cancelled' })
      .eq('id', order.id)
      .eq('status', 'paid');
  }

  return NextResponse.json({ ok: true });
}
