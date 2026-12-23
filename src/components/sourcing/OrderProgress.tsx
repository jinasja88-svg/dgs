'use client';

import { useState } from 'react';
import { CheckCircle2, ChevronDown, Circle, CircleDot } from 'lucide-react';
import { getSourcingStatusLabel } from '@/lib/utils';
import {
  PROGRESS_OPTIONS,
  SHIPPING_METHODS,
  STAGE_INFO,
  isFulfillmentStage,
  isShippingMethod,
} from '@/lib/fulfillment';
import type { SourcingOrder, SourcingOrderStatus } from '@/types';

const STATUS_FLOW: SourcingOrderStatus[] = ['pending', 'paid', 'purchasing', 'shipping', 'delivered'];

const STATUS_DESCRIPTION: Partial<Record<SourcingOrderStatus, string>> = {
  pending: '결제를 마치면 구매 대행이 시작됩니다.',
  paid: '결제를 확인했습니다. 담당자가 1688 판매자에게 주문을 넣을 예정입니다.',
  purchasing: '1688에서 구매를 진행하고 있습니다.',
  shipping: '한국으로 배송 중입니다.',
  delivered: '배송이 완료되었습니다.',
};

function formatDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

const stepLabel = (step: string) => PROGRESS_OPTIONS.find((o) => o.value === step)?.label.replace(/ \(.*\)$/, '') ?? step;

/** 주문 진행 상황: 5단계 요약 + 현재 세부 단계 설명 + 단계 이력 */
export default function OrderProgress({ order }: { order: SourcingOrder }) {
  const [showHistory, setShowHistory] = useState(false);

  if (order.status === 'cancelled') {
    return (
      <div className="flex items-center gap-2 p-4 bg-red-50 rounded-[var(--radius-md)] text-sm text-danger" role="status">
        <Circle className="w-5 h-5 flex-shrink-0" aria-hidden="true" /> 주문이 취소되었습니다.
      </div>
    );
  }

  const currentIndex = STATUS_FLOW.indexOf(order.status);
  const stage =
    isFulfillmentStage(order.fulfillment_stage) && STAGE_INFO[order.fulfillment_stage].status === order.status
      ? STAGE_INFO[order.fulfillment_stage]
      : null;
  const history = Array.isArray(order.stage_history) ? order.stage_history : [];
  const method = isShippingMethod(order.shipping_method) ? SHIPPING_METHODS[order.shipping_method] : null;

  return (
    <div>
      <ol className="flex items-start justify-between py-2" aria-label="주문 진행 단계">
        {STATUS_FLOW.map((status, i) => {
          const done = i < currentIndex;
          const current = i === currentIndex;
          return (
            <li key={status} className="flex flex-col items-center flex-1 min-w-0" aria-current={current ? 'step' : undefined}>
              <div className="flex items-center w-full">
                <div className={`flex-1 h-0.5 ${i === 0 ? 'invisible' : i <= currentIndex ? 'bg-primary' : 'bg-border'}`} />
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                    done || current ? 'bg-primary text-white' : 'bg-surface-soft text-text-tertiary'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  ) : current ? (
                    <CircleDot className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>
                <div
                  className={`flex-1 h-0.5 ${i === STATUS_FLOW.length - 1 ? 'invisible' : i < currentIndex ? 'bg-primary' : 'bg-border'}`}
                />
              </div>
              <span
                className={`text-[11px] sm:text-xs mt-2 text-center leading-tight break-keep ${
                  done || current ? 'text-primary font-medium' : 'text-text-tertiary'
                }`}
              >
                {getSourcingStatusLabel(status)}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 p-4 bg-surface-soft rounded-[var(--radius-md)]" role="status">
        <p className="text-sm font-semibold text-text-primary">{stage?.label ?? getSourcingStatusLabel(order.status)}</p>
        <p className="text-sm text-text-secondary mt-1 leading-relaxed">
          {order.stock_hold && order.stock_location !== 'kr' && order.status === 'purchasing' && order.fulfillment_stage === 'warehouse_in'
            ? '물류센터에 입고되어 보관 중입니다. 아래 “보관 재고 · 출고 신청”에서 받을 수량만큼 출고를 신청해 주세요.'
            : order.stock_hold && order.stock_location === 'kr' && order.status === 'shipping' && order.fulfillment_stage === 'kr_delivery'
              ? '통관을 마치고 한국 창고에 보관 중입니다. 아래 “보관 재고 · 출고 신청”에서 받을 수량만큼 출고를 신청해 주세요.'
              : stage?.description ?? STATUS_DESCRIPTION[order.status]}
        </p>
        {method && order.status !== 'delivered' && order.fulfillment_stage !== 'kr_delivery' && (
          <p className="text-xs text-text-tertiary mt-2">
            국제 배송: {method.label} ({method.leadTime} 소요, 통관 상황에 따라 달라질 수 있습니다)
          </p>
        )}
      </div>

      {history.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className="inline-flex items-center gap-1 min-h-11 text-xs font-medium text-text-secondary hover:text-text-primary transition-colors"
          >
            진행 이력 {history.length}건
            <ChevronDown className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {showHistory && (
            <ol className="mt-1 space-y-2 border-l border-border pl-4">
              {[...history].reverse().map((h, i) => (
                <li key={`${h.step}-${h.at}`} className="text-xs">
                  <span className={i === 0 ? 'font-medium text-text-primary' : 'text-text-secondary'}>{stepLabel(h.step)}</span>
                  <span className="text-text-tertiary ml-2">{formatDateTime(h.at)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
