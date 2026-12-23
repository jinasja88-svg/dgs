/**
 * 상담 AI에 붙이는 가변 정보: 관리자가 등록한 FAQ, 고객의 주문·반품 현황.
 * 관리자 메모(admin_note)와 결제 키 같은 내부 값은 넣지 않는다.
 */
import { createAdminClient } from '@/lib/supabase-admin';
import { getSourcingStatusLabel } from '@/lib/utils';
import { getOrderAmount } from '@/lib/checkout-payment';
import { DOMESTIC_CARRIERS, SHIPPING_METHODS, STAGE_INFO, getDomesticCarrier, intlPaymentDeadline, isFulfillmentStage, isShippingMethod } from '@/lib/fulfillment';
import type { SourcingOrderStatus } from '@/types';

const FAQ_TTL_MS = 10 * 60_000;
let faqCache: { text: string; expiresAt: number } | null = null;

/** 공개 FAQ (10분 캐시). 없으면 빈 문자열 */
export async function getFaqText(): Promise<string> {
  if (faqCache && faqCache.expiresAt > Date.now()) return faqCache.text;
  let text = '';
  try {
    const { data } = await createAdminClient()
      .from('cs_faqs')
      .select('category, question, answer')
      .eq('is_published', true)
      .order('sort_order', { ascending: true })
      .limit(80);
    if (data?.length) {
      text =
        '# 자주 묻는 질문 (관리자가 등록한 공식 답변, 위 안내와 다르면 이쪽을 따르세요)\n' +
        data.map((f) => `Q. [${f.category}] ${f.question}\nA. ${f.answer}`).join('\n\n');
    }
  } catch {
    // FAQ 없이 진행
  }
  faqCache = { text, expiresAt: Date.now() + FAQ_TTL_MS };
  return text;
}

type OrderItem = { title?: string; sku_name?: string; quantity?: number };

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;

function formatKst(iso: string | null | undefined) {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export async function buildCustomerContext(
  userId: string,
  info: { name: string | null; alreadyEscalated: boolean }
): Promise<string> {
  const admin = createAdminClient();
  const [{ data: orders }, { data: returns }] = await Promise.all([
    admin
      .from('sourcing_orders')
      .select('id, order_number, status, created_at, updated_at, items, total_krw, shipping_fee, service_fee, tracking_number, fulfillment_stage, shipping_method, intl_shipping_fee, intl_quoted_at, intl_paid_at, inspection_result, inspection_note, customer_notice, domestic_carrier, packing_reinforce, insurance_requested, rocket_growth, stock_hold, stock_location')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10),
    admin
      .from('cs_returns')
      .select('order_id, return_type, reason, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(5),
  ]);

  const lines: string[] = ['# [고객 정보] (이 고객 본인의 정보만 있습니다)'];
  lines.push(`- 지금: ${formatKst(new Date().toISOString())} (한국 시간)`);
  if (info.name) lines.push(`- 이름: ${info.name}`);
  if (info.alreadyEscalated) lines.push('- 이 대화는 이미 담당자 확인을 요청해 둔 상태입니다.');

  if (!orders?.length) {
    lines.push('- 주문 내역 없음');
  } else {
    lines.push(`- 최근 주문 ${orders.length}건 (최신순):`);
    for (const o of orders) {
      const items = (Array.isArray(o.items) ? (o.items as OrderItem[]) : [])
        .slice(0, 5)
        .map((it) => `${it.title ?? '상품'}${it.sku_name ? `(${it.sku_name})` : ''} x${it.quantity ?? 1}`)
        .join(', ');
      lines.push(
        `  · 주문번호 ${o.order_number} | 상태: ${getSourcingStatusLabel(o.status as SourcingOrderStatus) ?? o.status}` +
          ` | 주문일 ${formatKst(o.created_at)} | 최근 변경 ${formatKst(o.updated_at)}` +
          (isFulfillmentStage(o.fulfillment_stage) && STAGE_INFO[o.fulfillment_stage].status === o.status
            ? ` | 세부 단계: ${STAGE_INFO[o.fulfillment_stage].label}`
            : '') +
          ` | 상품 결제 금액 ${won(getOrderAmount(o))}` +
          (isShippingMethod(o.shipping_method) ? ` | 국제 배송: ${SHIPPING_METHODS[o.shipping_method].label}` : '') +
          (typeof o.intl_shipping_fee === 'number' && o.intl_shipping_fee > 0
            ? ` | 국제운송비 견적 ${won(o.intl_shipping_fee)} (${
                o.intl_paid_at
                  ? `결제 완료 ${formatKst(o.intl_paid_at)}`
                  : `결제 대기${
                      intlPaymentDeadline(o as Parameters<typeof intlPaymentDeadline>[0])
                        ? `, 기한 ${formatKst(intlPaymentDeadline(o as Parameters<typeof intlPaymentDeadline>[0])!.toISOString())}`
                        : ''
                    }`
              })`
            : ' | 국제운송비 견적 전') +
          (o.rocket_growth ? ' | 쿠팡 로켓그로스 입고 신청' : '') +
          (o.stock_hold ? ` | ${o.stock_location === 'kr' ? '한국 창고' : '중국 물류센터'} 보관 후 나눠 받기 주문 (출고 신청·견적은 주문 상세의 "보관 재고 · 출고 신청"에서)` : '') +
          (o.packing_reinforce || o.insurance_requested ? ` | 부가 서비스: ${[o.packing_reinforce && '포장 보강', o.insurance_requested && '운송 보험'].filter(Boolean).join(', ')}` : '') +
          (o.customer_notice ? ` | 담당자가 고객에게 남긴 안내(답변 대기): ${o.customer_notice}` : '') +
          (o.inspection_result
            ? ` | 검수: ${o.inspection_result === 'ok' ? '이상 없음' : '문제 있음'}${o.inspection_note ? ` (${o.inspection_note})` : ''}`
            : '') +
          (o.tracking_number ? ` | 국내 택배 ${DOMESTIC_CARRIERS[getDomesticCarrier(o.domestic_carrier)].label} 송장번호 ${o.tracking_number}` : '') +
          ` | 상세 /sourcing-orders/${o.id}` +
          (items ? ` | 상품: ${items}` : '')
      );
    }
  }

  if (returns?.length) {
    const orderNumber = new Map((orders ?? []).map((o) => [o.id, o.order_number]));
    lines.push('- 반품·교환 신청:');
    for (const r of returns) {
      lines.push(
        `  · 주문 ${orderNumber.get(r.order_id) ?? r.order_id} | ${r.return_type} | 사유 ${r.reason} | 처리 상태 ${r.status} | 신청 ${formatKst(r.created_at)}`
      );
    }
  }

  return lines.join('\n');
}
