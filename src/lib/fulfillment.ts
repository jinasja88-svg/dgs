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

export type ShippingMethod = 'sea' | 'air' | 'lcl';

export const SHIPPING_METHODS: Record<ShippingMethod, { label: string; leadTime: string; note: string }> = {
  sea: { label: '해운', leadTime: '출고 후 7~15일', note: '운송비가 저렴해 대부분의 주문에 알맞습니다.' },
  air: { label: '항공', leadTime: '출고 후 2~5일', note: '빠르지만 운송비가 더 높습니다.' },
  lcl: { label: '대량 화물(LCL)', leadTime: '출고 후 2~3일', note: '가구·대량 주문용. 부피 기준 견적, 국내는 화물 택배(착불).' },
};

export function isShippingMethod(value: unknown): value is ShippingMethod {
  return value === 'sea' || value === 'air' || value === 'lcl';
}

// ── 국제운송비 견적·추가 결제 ─────────────────────────────────────────────────

/** 견적 안내 후 이 기간 안에 결제하지 않으면 물류센터 보관 기한이 끝난다 (파트너 기준: 미결제 30일 보관 후 폐기) */
export const INTL_QUOTE_PAYMENT_DAYS = 30;

/** 부피 무게 할증이 붙지 않는 기준 (파트너 안내) */
/** 파트너 할증료 표: 해운 무게 할증은 4kg 초과부터, 부피 할증은 세 변의 합 80cm 초과부터 (항공은 2kg부터 무게 할증) */
export const VOLUME_SURCHARGE_FREE = '해운 기준으로 무게 4kg 이하이고 세 변의 합이 80cm 이내인 상자는 무게·부피 할증이 없습니다.';

/** 파트너 물류센터 보관 기한(일). 지나면 자동 폐기된다 — 관리자 화면 참고용 */
export const PARTNER_STORAGE_DAYS = { unpaid: 30, wrongArrival: 60, stocked: 180 } as const;

/** 관리자가 고객 안내를 쓸 때 고르는 기본 문구 (품절·가격 변동·옵션 변경 시 고객에게 바로 연락한다는 파트너 절차) */
export const CUSTOMER_NOTICE_TEMPLATES: { label: string; text: string }[] = [
  { label: '품절', text: '주문하신 상품이 판매자 쪽에서 품절되었습니다. 대체할 상품 링크를 1:1 상담으로 알려 주시면 그 상품으로 진행하고, 원하시면 같은 상품을 다른 판매자에게서 찾아보거나 환불해 드립니다.' },
  { label: '가격 변동', text: '판매자가 상품 가격을 변경해 주문 금액과 차이가 생겼습니다. 변경된 금액으로 진행할지, 취소하고 환불받을지 1:1 상담으로 알려 주세요.' },
  { label: '옵션 변경', text: '주문하신 옵션을 판매자가 더 이상 판매하지 않습니다. 다른 옵션으로 바꿀지, 취소하고 환불받을지 1:1 상담으로 알려 주세요.' },
  { label: '운송장 변경', text: '화물이 여러 상자로 나뉘어 국내 운송장 번호가 변경되었습니다. 주문 상세의 운송장 번호로 조회해 주세요.' },
];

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

// ── 국내 택배사 ───────────────────────────────────────────────────────────────

export type DomesticCarrier = 'cj' | 'kyungdong' | 'daesin' | 'other';

/**
 * 통관 후 국내 배송 택배사 (파트너 공지 기준).
 * 세관 현장에서 CJ대한통운 기사가 물품을 보고 배송 가능 여부를 정한다. 세 변의 합 160cm 이상, 한 변 1m 이상,
 * 20kg 이상, 마대·이형 포장은 경동택배·대신택배(착불)로 넘어가고, 한 변 3m 이상은 용달로 바뀔 수 있다.
 */
export const DOMESTIC_CARRIERS: Record<DomesticCarrier, { label: string; cod: boolean; trackingUrl: ((no: string) => string) | null }> = {
  cj: { label: 'CJ대한통운', cod: false, trackingUrl: (no) => `https://trace.cjlogistics.com/next/tracking.html?wblNo=${encodeURIComponent(no)}` },
  kyungdong: { label: '경동택배', cod: true, trackingUrl: null },
  daesin: { label: '대신택배', cod: true, trackingUrl: null },
  other: { label: '기타(화물·용달)', cod: true, trackingUrl: null },
};

export function isDomesticCarrier(value: unknown): value is DomesticCarrier {
  return value === 'cj' || value === 'kyungdong' || value === 'daesin' || value === 'other';
}

/** 저장된 값이 없으면 CJ대한통운으로 본다 */
export function getDomesticCarrier(value: unknown): DomesticCarrier {
  return isDomesticCarrier(value) ? value : 'cj';
}

/** 대형·중량 화물 안내 (고객 화면·상담 AI 공용) */
export const LARGE_CARGO_NOTICE =
  '세 변의 합이 160cm 이상이거나 한 변이 1m 이상, 무게 20kg 이상인 화물은 CJ대한통운 대신 경동택배·대신택배로 배송될 수 있고, 이 경우 국내 배송비는 받으실 때 내는 착불입니다.';

/** 쿠팡 물류센터처럼 창고로 보이는 배송지 — 개인 통관이 안 되고 정식 수입신고(과세) 대상이다 */
export function isWarehouseAddress(address?: { address?: string | null; detail_address?: string | null; name?: string | null } | null): boolean {
  if (!address) return false;
  const text = `${address.address || ''} ${address.detail_address || ''} ${address.name || ''}`;
  return /쿠팡|로켓그로스|풀필먼트|물류센터|fulfillment/i.test(text);
}

export const WAREHOUSE_ADDRESS_NOTICE =
  '배송지가 쿠팡 등 물류센터 주소로 보입니다. 물류센터 주소로 가는 화물은 판매용으로 보아 정식 수입신고와 관세·부가세 납부 대상이 되며, 통관이 늦어지거나 추가 비용이 생길 수 있습니다. 입고 전에 쿠팡 쪽 입고 조건도 확인해 주세요.';

// ── 고객 응답에서 빼는 내부 값 ────────────────────────────────────────────────

const INTERNAL_ORDER_FIELDS = ['admin_note', 'partner_order_no', 'exported_at', 'intl_payment_key', 'payment_key'] as const;

/** 고객에게 주문을 돌려줄 때 관리자 메모·파트너 주문서 번호·결제 키 같은 내부 값을 뺀다 */
export function toCustomerOrder<T extends Record<string, unknown>>(order: T): T {
  const copy: Record<string, unknown> = { ...order };
  for (const field of INTERNAL_ORDER_FIELDS) delete copy[field];
  return copy as T;
}
