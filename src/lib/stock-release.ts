/**
 * 물류센터 보관 후 나눠 받기 — 배송대행 파트너(동백인터내셔널)의 "재고 등록 → 재고 출고신청" 흐름.
 * 보관 주문(sourcing_orders.stock_hold)은 물류센터 입고 뒤 한 번에 출고하지 않고 재고로 보관하며,
 * 고객이 필요한 수량만큼 출고를 신청할 때마다 그 출고분의 국제운송비를 견적·결제한다.
 * 서버·클라이언트 공용 (DB 접근 없음).
 */
import { FULFILLMENT_STAGES } from '@/lib/fulfillment';
import type { SourcingOrderItem, SourcingOrderStatus } from '@/types';

/** 보관 장소: cn = 중국 물류센터 (출고 때마다 국제운송), kr = 통관 뒤 한국 창고 (군포 3PL, 국내 택배로 출고) */
export type StockLocation = 'cn' | 'kr';

export function getStockLocation(value: unknown): StockLocation {
  return value === 'kr' ? 'kr' : 'cn';
}

export const STOCK_LOCATIONS: Record<StockLocation, { label: string; summary: string; feeLabel: string }> = {
  cn: { label: '중국 물류센터 보관', summary: '필요한 수량만 그때그때 한국으로 보냅니다. 국제운송비는 출고할 때마다 견적·결제합니다.', feeLabel: '국제운송 · 통관비' },
  kr: { label: '한국 창고 보관', summary: '전부 한 번에 들여와 한국 창고에 보관하고, 국내 택배로 나눠 보냅니다. 출고가 빠릅니다.', feeLabel: '국내 출고비' },
};

export type StockReleaseStatus = 'requested' | 'quoted' | 'paid' | 'shipped' | 'cancelled';

export interface StockReleaseItem {
  /** 주문 items 배열의 위치 */
  index: number;
  quantity: number;
}

export interface StockRelease {
  id: string;
  order_id: string;
  release_no: number;
  items: StockReleaseItem[];
  shipping_address: { name?: string; phone?: string; postal_code?: string; address?: string; detail_address?: string };
  shipping_method: 'sea' | 'air';
  note: string | null;
  status: StockReleaseStatus;
  fee_krw: number | null;
  quoted_at: string | null;
  paid_at: string | null;
  tracking_number: string | null;
  domestic_carrier: string | null;
  exported_at?: string | null;
  created_at: string;
}

export const RELEASE_STATUS_LABEL: Record<StockReleaseStatus, string> = {
  requested: '견적 준비 중',
  quoted: '출고비 결제 대기',
  paid: '출고 준비 중',
  shipped: '출고 완료',
  cancelled: '취소됨',
};

/** 한 주문에서 만들 수 있는 출고 신청 수 (취소 포함) */
export const MAX_RELEASES_PER_ORDER = 50;

const RELEASE_PAYMENT_PATTERN = /^(.+)-REL(\d{1,3})$/;

/** 출고분 운송비 결제의 paymentId: 주문번호-REL{순번} */
export function releasePaymentId(orderNumber: string, releaseNo: number): string {
  return `${orderNumber}-REL${releaseNo}`;
}

export function parseReleasePaymentId(paymentId: string): { orderNumber: string; releaseNo: number } | null {
  const match = RELEASE_PAYMENT_PATTERN.exec(paymentId);
  if (!match) return null;
  const releaseNo = Number(match[2]);
  return releaseNo > 0 ? { orderNumber: match[1], releaseNo } : null;
}

/** 창고에 입고된 뒤(재고로 잡힌 뒤)에만 출고를 신청할 수 있다 */
export function canRequestRelease(order: {
  status: SourcingOrderStatus;
  fulfillment_stage?: string | null;
  stock_hold?: boolean | null;
  stock_location?: string | null;
}): boolean {
  if (!order.stock_hold) return false;
  // 한국 창고 보관: 통관을 마치고 창고에 들어온 뒤 (단계 '국내 배송' = 한국 창고 입고·보관)
  if (getStockLocation(order.stock_location) === 'kr') return order.status === 'shipping' && order.fulfillment_stage === 'kr_delivery';
  if (order.status !== 'purchasing') return false;
  const stage = FULFILLMENT_STAGES.indexOf(order.fulfillment_stage as (typeof FULFILLMENT_STAGES)[number]);
  return stage >= FULFILLMENT_STAGES.indexOf('warehouse_in');
}

/** 상품별 남은 보관 수량 (취소되지 않은 출고 신청을 뺀 값) */
export function remainingStock(
  items: Pick<SourcingOrderItem, 'quantity'>[],
  releases: Pick<StockRelease, 'items' | 'status'>[]
): number[] {
  const left = items.map((item) => item.quantity);
  for (const release of releases) {
    if (release.status === 'cancelled') continue;
    for (const line of release.items ?? []) {
      if (line.index >= 0 && line.index < left.length) left[line.index] -= line.quantity;
    }
  }
  return left.map((n) => Math.max(0, n));
}

/** 고객에게 돌려줄 때 결제 키 같은 내부 값을 뺀다 */
export function toCustomerRelease<T extends Record<string, unknown>>(release: T): T {
  const copy: Record<string, unknown> = { ...release };
  delete copy.payment_key;
  delete copy.exported_at;
  delete copy.user_id;
  return copy as T;
}
