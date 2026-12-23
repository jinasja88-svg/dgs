/**
 * 보관 재고 출고분의 운송비 결제 확정 — 서버 전용.
 * 브라우저 승인 확인(/api/checkout/confirm)과 포트원 웹훅이 같은 함수를 쓴다 (confirmIntlPayment 와 같은 구조).
 */
import { createAdminClient } from '@/lib/supabase-admin';
import { isAcceptedPortoneChannel, type PortonePayment } from '@/lib/portone';
import { sendPushToAdmins, sendPushToUser } from '@/lib/push';

export type ReleaseConfirmResult =
  | { ok: true; orderNumber: string; alreadyPaid: boolean }
  | { ok: false; status: number; error: string; flagged?: string };

export async function confirmReleasePayment(
  orderNumber: string,
  releaseNo: number,
  payment: PortonePayment,
  /** 브라우저 확인에서는 본인 주문만 확정한다. 웹훅은 생략 */
  userId?: string
): Promise<ReleaseConfirmResult> {
  const admin = createAdminClient();
  let orderQuery = admin.from('sourcing_orders').select('id, user_id, order_number, status').eq('order_number', orderNumber);
  if (userId) orderQuery = orderQuery.eq('user_id', userId);
  const { data: order } = await orderQuery.maybeSingle();
  if (!order) return { ok: false, status: 404, error: '주문을 찾을 수 없습니다.' };

  const { data: release } = await admin
    .from('stock_releases')
    .select('id, status, fee_krw, paid_at')
    .eq('order_id', order.id)
    .eq('release_no', releaseNo)
    .maybeSingle();
  if (!release) return { ok: false, status: 404, error: '출고 신청을 찾을 수 없습니다.' };
  if (release.paid_at) return { ok: true, orderNumber: order.order_number, alreadyPaid: true };

  if (payment.status !== 'PAID') {
    return { ok: false, status: 400, error: `결제가 완료되지 않았습니다. (상태: ${payment.status})` };
  }
  if (!isAcceptedPortoneChannel(payment)) {
    console.error(`[release-payment] test-channel payment rejected: order=${orderNumber} release=${releaseNo}`);
    return { ok: false, status: 400, error: '테스트 결제는 확정되지 않습니다. 고객센터로 문의해주세요.', flagged: 'test_channel' };
  }
  if (release.status !== 'quoted' || !(typeof release.fee_krw === 'number' && release.fee_krw > 0) || order.status === 'cancelled') {
    console.error(`[release-payment] paid but release is not awaiting payment: order=${orderNumber} release=${releaseNo}`);
    return { ok: false, status: 409, error: '운송비를 결제할 수 있는 출고 신청 상태가 아닙니다. 고객센터로 문의해주세요.', flagged: 'not_due' };
  }
  if (payment.amount.total !== release.fee_krw || payment.currency !== 'KRW') {
    console.error(
      `[release-payment] amount mismatch: order=${orderNumber} release=${releaseNo} expected=${release.fee_krw} paid=${payment.amount.total} ${payment.currency}`
    );
    return { ok: false, status: 400, error: '결제 금액이 견적 금액과 일치하지 않습니다. 고객센터로 문의해주세요.', flagged: 'amount_mismatch' };
  }

  const now = new Date().toISOString();
  const { data: updated, error } = await admin
    .from('stock_releases')
    .update({ status: 'paid', paid_at: now, payment_key: payment.transactionId || payment.id, updated_at: now })
    .eq('id', release.id)
    .eq('status', 'quoted') // 브라우저 확인과 웹훅이 동시에 와도 한 번만 반영
    .is('paid_at', null)
    .select('id')
    .maybeSingle();
  if (error) return { ok: false, status: 500, error: '출고 신청 상태 업데이트에 실패했습니다.' };

  if (updated) {
    await Promise.allSettled([
      sendPushToUser(order.user_id, {
        title: '출고 운송비 결제 완료',
        body: `주문 ${order.order_number}의 ${releaseNo}차 출고를 준비합니다.`,
        url: `/sourcing-orders/${order.id}`,
      }),
      sendPushToAdmins({
        title: '보관 재고 출고 결제 완료',
        body: `주문 ${order.order_number} · ${releaseNo}차 출고 — 출고 신청서를 올려 주세요.`,
        url: `/admin/sourcing-orders?q=${encodeURIComponent(order.order_number)}`,
      }),
    ]);
  }
  return { ok: true, orderNumber: order.order_number, alreadyPaid: !updated };
}
