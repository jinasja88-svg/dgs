/**
 * 국제운송비(견적) 추가 결제 확정 — 서버 전용.
 * 브라우저 승인 확인(/api/checkout/confirm)과 포트원 웹훅이 같은 함수를 쓴다.
 * 포트원 원장(payment)은 호출하는 쪽이 단건조회로 가져온 것만 넘긴다.
 */
import { createAdminClient } from '@/lib/supabase-admin';
import { isAcceptedPortoneChannel, type PortonePayment } from '@/lib/portone';
import { appendStageHistory, isIntlPaymentDue } from '@/lib/fulfillment';
import { getOrderStagePush, sendPushToAdmins, sendPushToUser } from '@/lib/push';
import type { SourcingOrderStatus } from '@/types';

export type IntlConfirmResult =
  | { ok: true; orderNumber: string; alreadyPaid: boolean }
  | { ok: false; status: number; error: string; flagged?: string };

export async function confirmIntlPayment(
  orderNumber: string,
  payment: PortonePayment,
  /** 브라우저 확인에서는 본인 주문만 확정한다. 웹훅은 생략 */
  userId?: string
): Promise<IntlConfirmResult> {
  const admin = createAdminClient();
  let query = admin
    .from('sourcing_orders')
    .select('id, user_id, order_number, status, fulfillment_stage, stage_history, intl_shipping_fee, intl_quoted_at, intl_paid_at')
    .eq('order_number', orderNumber);
  if (userId) query = query.eq('user_id', userId);
  const { data: order } = await query.single();

  if (!order) return { ok: false, status: 404, error: '주문을 찾을 수 없습니다.' };
  if (order.intl_paid_at) return { ok: true, orderNumber: order.order_number, alreadyPaid: true };

  if (payment.status !== 'PAID') {
    return { ok: false, status: 400, error: `결제가 완료되지 않았습니다. (상태: ${payment.status})` };
  }
  if (!isAcceptedPortoneChannel(payment)) {
    console.error(`[intl-payment] test-channel payment rejected: order=${orderNumber}`);
    return { ok: false, status: 400, error: '테스트 결제는 확정되지 않습니다. 고객센터로 문의해주세요.', flagged: 'test_channel' };
  }
  if (!isIntlPaymentDue({ ...order, status: order.status as SourcingOrderStatus })) {
    console.error(`[intl-payment] paid but order is not awaiting a quote payment: order=${orderNumber}`);
    return { ok: false, status: 409, error: '국제운송비를 결제할 수 있는 주문 상태가 아닙니다. 고객센터로 문의해주세요.', flagged: 'not_due' };
  }
  if (payment.amount.total !== order.intl_shipping_fee || payment.currency !== 'KRW') {
    console.error(
      `[intl-payment] amount mismatch: order=${orderNumber} expected=${order.intl_shipping_fee} paid=${payment.amount.total} ${payment.currency}`
    );
    return { ok: false, status: 400, error: '결제 금액이 견적 금액과 일치하지 않습니다. 고객센터로 문의해주세요.', flagged: 'amount_mismatch' };
  }

  const now = new Date().toISOString();
  const { data: updated, error } = await admin
    .from('sourcing_orders')
    .update({
      fulfillment_stage: 'quote_paid',
      intl_paid_at: now,
      intl_payment_key: payment.transactionId || payment.id,
      stage_history: appendStageHistory(order.stage_history, 'purchasing:quote_paid', now),
    })
    .eq('id', order.id)
    .is('intl_paid_at', null) // 브라우저 확인과 웹훅이 동시에 와도 한 번만 반영
    .select('id')
    .maybeSingle();
  if (error) return { ok: false, status: 500, error: '주문 상태 업데이트에 실패했습니다.' };

  if (updated) {
    // 알림 실패가 결제 확정을 막지 않게 한다
    const message = getOrderStagePush('quote_paid', order.order_number);
    await Promise.allSettled([
      message ? sendPushToUser(order.user_id, { ...message, url: `/sourcing-orders/${order.id}` }) : Promise.resolve(),
      sendPushToAdmins({
        title: '국제운송비 결제 완료',
        body: `주문 ${order.order_number} — 출고를 진행해 주세요.`,
        url: `/admin/sourcing-orders?q=${encodeURIComponent(order.order_number)}`,
      }),
    ]);
  }
  return { ok: true, orderNumber: order.order_number, alreadyPaid: !updated };
}
