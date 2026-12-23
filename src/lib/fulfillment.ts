/**
 * 배송대행 파트너(동백인터내셔널) 기준 주문 진행 단계 — 화면·관리자·상담 AI·푸시가 모두 이 파일을 따른다.
 *
 * 파트너 업무 순서: 상품 주문 → 현지 트래킹 번호 확인 → 입고 및 검수 → 견적 청구 → 포장 → 출고 준비
 *                  → 세관 신고 → 통관 → 배송 완료.
 * DB의 status(6가지)는 그대로 두고, '구매 진행중'과 '배송중' 안의 세부 단계를 fulfillment_stage 로 기록한다.
 * 파트너와는 API 연동이 없어 (별도 협의 사항) 관리자가 주문서 엑셀을 내보내고 단계를 직접 갱신한다.
 */
import type { SourcingOrderStatus } from '@/types';

export type FulfillmentStage =
  | 'cn_ordered'
  | 'cn_shipped'
  | 'warehouse_in'
  | 'quote_sent'
  | 'quote_paid'
  | 'packed'
  | 'departed'
  | 'customs'
  | 'kr_delivery';

export const FULFILLMENT_STAGES: FulfillmentStage[] = [
  'cn_ordered',
  'cn_shipped',
  'warehouse_in',
  'quote_sent',
  'quote_paid',
  'packed',
  'departed',
  'customs',
  'kr_delivery',
];

interface StageInfo {
  label: string;
  /** 고객에게 보여 주는 한 줄 설명 */
  description: string;
  status: SourcingOrderStatus;
}

export const STAGE_INFO: Record<FulfillmentStage, StageInfo> = {
  cn_ordered: { label: '1688 주문 완료', description: '판매자에게 주문을 넣었습니다. 판매자 발송을 기다리고 있습니다.', status: 'purchasing' },
  cn_shipped: { label: '판매자 발송', description: '판매자가 상품을 보냈습니다. 중국 물류센터로 이동 중입니다.', status: 'purchasing' },
  warehouse_in: { label: '물류센터 입고·검수', description: '중국 물류센터에 도착해 수량과 상태를 확인하고 있습니다.', status: 'purchasing' },
  quote_sent: { label: '국제운송비 결제 대기', description: '무게·부피를 확인해 국제운송비를 안내드렸습니다. 결제하시면 출고를 준비합니다.', status: 'purchasing' },
  quote_paid: { label: '국제운송비 결제 완료', description: '국제운송비 결제를 확인했습니다. 포장과 출고를 준비합니다.', status: 'purchasing' },
  packed: { label: '포장·출고 준비', description: '상품을 포장하고 출고를 준비하고 있습니다.', status: 'purchasing' },
  departed: { label: '국제 운송 중', description: '중국에서 출발해 한국으로 오고 있습니다.', status: 'shipping' },
  customs: { label: '통관 중', description: '한국 세관에서 통관 절차를 밟고 있습니다.', status: 'shipping' },
  kr_delivery: { label: '국내 배송 중', description: '통관을 마치고 국내 택배로 배송 중입니다.', status: 'shipping' },
};

export function isFulfillmentStage(value: unknown): value is FulfillmentStage {
  return typeof value === 'string' && value in STAGE_INFO;
}

/** 세부 단계가 속한 주문 상태 */
export function statusForStage(stage: FulfillmentStage): SourcingOrderStatus {
  return STAGE_INFO[stage].status;
}

/**
 * 관리자 화면의 "진행 단계" 한 줄 선택지: 상태와 세부 단계를 한 목록으로 합친 것.
 * 값은 `status` 또는 `status:stage` 형식.
 */
export const PROGRESS_OPTIONS: Array<{ value: string; label: string; status: SourcingOrderStatus; stage: FulfillmentStage | null }> = [
  { value: 'pending', label: '주문 접수 (결제 전)', status: 'pending', stage: null },
  { value: 'paid', label: '결제 완료 (발주 전)', status: 'paid', stage: null },
  ...FULFILLMENT_STAGES.map((stage) => ({
    value: `${STAGE_INFO[stage].status}:${stage}`,
    label: STAGE_INFO[stage].label,
    status: STAGE_INFO[stage].status,
    stage,
  })),
  { value: 'delivered', label: '배송 완료', status: 'delivered', stage: null },
  { value: 'cancelled', label: '취소됨', status: 'cancelled', stage: null },
];

export function progressValue(order: { status: SourcingOrderStatus; fulfillment_stage?: string | null }): string {
  if (isFulfillmentStage(order.fulfillment_stage) && STAGE_INFO[order.fulfillment_stage].status === order.status) {
    return `${order.status}:${order.fulfillment_stage}`;
  }
  // 단계 기록이 없는 예전 주문: 그 상태의 첫 단계로 본다
  if (order.status === 'purchasing') return 'purchasing:cn_ordered';
  if (order.status === 'shipping') return 'shipping:departed';
  return order.status;
}

/** 고객·관리자에게 보여 줄 현재 진행 문구 (세부 단계가 있으면 그 이름) */
export function getProgressLabel(
  order: { status: SourcingOrderStatus; fulfillment_stage?: string | null },
  statusLabel: (status: SourcingOrderStatus) => string
): string {
  if (
    (order.status === 'purchasing' || order.status === 'shipping') &&
    isFulfillmentStage(order.fulfillment_stage) &&
    STAGE_INFO[order.fulfillment_stage].status === order.status
  ) {
    return STAGE_INFO[order.fulfillment_stage].label;
  }
  return statusLabel(order.status);
}

// ── 국제 배송 방식 ────────────────────────────────────────────────────────────

export type ShippingMethod = 'sea' | 'air';

export const SHIPPING_METHODS: Record<ShippingMethod, { label: string; leadTime: string; note: string }> = {
  sea: { label: '해운', leadTime: '출고 후 7~15일', note: '운송비가 저렴해 대부분의 주문에 알맞습니다.' },
  air: { label: '항공', leadTime: '출고 후 2~5일', note: '빠르지만 운송비가 더 높습니다.' },
};

export function isShippingMethod(value: unknown): value is ShippingMethod {
  return value === 'sea' || value === 'air';
}

// ── 국제운송비 견적·추가 결제 ─────────────────────────────────────────────────

/** 견적 안내 후 이 기간 안에 결제하지 않으면 물류센터 보관 기한이 끝난다 (파트너 기준: 미결제 30일 보관 후 폐기) */
export const INTL_QUOTE_PAYMENT_DAYS = 30;

/** 부피 무게 할증이 붙지 않는 기준 (파트너 안내) */
export const VOLUME_SURCHARGE_FREE = '무게 4kg 미만이고 세 변의 합이 80cm 이내인 상자는 부피 할증이 없습니다.';

const INTL_PAYMENT_SUFFIX = '-INTL';

/** 국제운송비 결제의 포트원 paymentId. 상품 결제(= 주문번호)와 겹치지 않게 접미사를 붙인다 */
export function intlPaymentId(orderNumber: string): string {
  return `${orderNumber}${INTL_PAYMENT_SUFFIX}`;
}

/** paymentId 가 국제운송비 결제면 주문번호를, 아니면 null */
export function parseIntlPaymentId(paymentId: string): string | null {
  return paymentId.endsWith(INTL_PAYMENT_SUFFIX) && paymentId.length > INTL_PAYMENT_SUFFIX.length
    ? paymentId.slice(0, -INTL_PAYMENT_SUFFIX.length)
    : null;
}

interface IntlQuoteOrder {
  status: SourcingOrderStatus;
  fulfillment_stage?: string | null;
  intl_shipping_fee?: number | null;
  intl_quoted_at?: string | null;
  intl_paid_at?: string | null;
}

/** 고객이 지금 국제운송비를 결제해야 하는 주문인지 */
export function isIntlPaymentDue(order: IntlQuoteOrder): boolean {
  return (
    order.status === 'purchasing' &&
    order.fulfillment_stage === 'quote_sent' &&
    !order.intl_paid_at &&
    typeof order.intl_shipping_fee === 'number' &&
    order.intl_shipping_fee > 0
  );
}

/** 견적 결제 기한 (견적 안내일 + 보관 기간). 견적 안내 시각이 없으면 null */
export function intlPaymentDeadline(order: IntlQuoteOrder): Date | null {
  if (!order.intl_quoted_at) return null;
  const quoted = new Date(order.intl_quoted_at);
  if (Number.isNaN(quoted.getTime())) return null;
  return new Date(quoted.getTime() + INTL_QUOTE_PAYMENT_DAYS * 24 * 60 * 60 * 1000);
}

// ── 단계 이력 ────────────────────────────────────────────────────────────────

export interface StageHistoryEntry {
  /** PROGRESS_OPTIONS 의 value (status 또는 status:stage) */
  step: string;
  at: string;
}

export function appendStageHistory(history: unknown, step: string, at = new Date().toISOString()): StageHistoryEntry[] {
  const list = Array.isArray(history)
    ? (history as StageHistoryEntry[]).filter((h) => h && typeof h.step === 'string' && typeof h.at === 'string')
    : [];
  if (list[list.length - 1]?.step === step) return list;
  return [...list, { step, at }].slice(-40);
}
