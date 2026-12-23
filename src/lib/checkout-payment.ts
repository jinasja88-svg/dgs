import * as PortOne from '@portone/browser-sdk/v2';
import { isNative } from '@/lib/capacitor';
import { NATIVE_APP_SCHEME } from '@/lib/native-scheme';

/** 결제가 어디서 시작됐는지 — 결제 완료 후 무엇을 비울지 결정한다 (resume: 주문 내역에서 이어서 결제, intl: 국제운송비 추가 결제) */
export type PaySource = 'cart' | 'buy-now' | 'resume' | 'intl' | 'release';
export type PayMethod = 'CARD' | 'EASY_PAY';

export interface PayableOrder {
  order_number: string;
  /** 포트원 paymentId. 생략하면 주문번호 (국제운송비 결제는 intlPaymentId(주문번호)) */
  paymentId?: string;
  /** 서버가 확정한 결제 금액 (상품 + 배송비 + 수수료, 또는 국제운송비 견적) */
  amount: number;
  orderName: string;
}

export type PayResult =
  | { status: 'paid' }
  /** 사용자가 결제창을 닫았거나 PG에서 실패 — 주문은 결제 대기로 남아 다시 결제할 수 있다 */
  | { status: 'not-paid'; message: string }
  /** 결제는 됐을 수 있으나 서버 확인에 실패 */
  | { status: 'unconfirmed'; message: string };

export function getOrderAmount(order: { total_krw?: number | null; shipping_fee?: number | null; service_fee?: number | null }): number {
  return (order.total_krw ?? 0) + (order.shipping_fee ?? 0) + (order.service_fee ?? 0);
}

export function getOrderName(items: Array<{ title: string }>): string {
  const first = items[0]?.title || '소싱 주문';
  return (items.length > 1 ? `${first} 외 ${items.length - 1}건` : first).slice(0, 100);
}

/**
 * 결제 대기 주문에 대해 포트원 결제창을 띄우고 서버 승인 확인까지 마친다.
 * 모바일(리다이렉트 방식)에서는 이 함수가 끝나기 전에 /checkout/success 로 이동하며, 거기서 승인 확인을 이어간다.
 */
export async function payForOrder(
  order: PayableOrder,
  options: {
    payMethod: PayMethod;
    source: PaySource;
    customer: { fullName?: string; phoneNumber?: string; email?: string };
  }
): Promise<PayResult> {
  const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
  const channelKey =
    options.payMethod === 'CARD'
      ? process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY_CARD
      : process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY_EASYPAY;
  if (!storeId || !channelKey) {
    return { status: 'not-paid', message: '결제 설정이 완료되지 않았습니다. 고객센터로 문의해주세요.' };
  }

  const payment = await PortOne.requestPayment({
    storeId,
    channelKey,
    paymentId: order.paymentId ?? order.order_number,
    orderName: order.orderName,
    totalAmount: order.amount,
    currency: 'CURRENCY_KRW',
    payMethod: options.payMethod,
    customer: options.customer, // email: 이니시스 V2 일반결제 필수
    redirectUrl: `${window.location.origin}/checkout/success?source=${options.source}`,
    // 앱: 카드사·간편결제 앱에서 인증을 마친 뒤 이 앱으로 돌아오기 위한 스킴
    ...(isNative && { appScheme: `${NATIVE_APP_SCHEME}://` }),
  });

  if (!payment || payment.code !== undefined) {
    return { status: 'not-paid', message: '결제가 완료되지 않았습니다. 다시 시도해주세요.' };
  }

  // 서버 승인 확인 (금액·상태 검증)
  const confirmRes = await fetch('/api/checkout/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentId: payment.paymentId }),
  });
  if (!confirmRes.ok) {
    const data = await confirmRes.json().catch(() => ({}));
    return { status: 'unconfirmed', message: data.error || '결제 확인에 실패했습니다. 고객센터로 문의해주세요.' };
  }
  return { status: 'paid' };
}
