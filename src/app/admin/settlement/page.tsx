'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import { formatPrice, formatDate, getSourcingStatusLabel } from '@/lib/utils';
import { DEFAULT_PARTNER_TERMS, type PartnerTerms } from '@/lib/intl-rates';
import type { SourcingOrderStatus } from '@/types';

interface SettlementSummary {
  total_orders: number;
  total_krw: number;
  total_service_fee: number;
  cancelled_krw: number;
  delivered_count: number;
  partner_purchase_krw?: number;
  partner_intl_krw?: number;
}

interface SettlementData {
  year: number;
  month: number;
  summary: SettlementSummary;
  by_status: Record<string, { count: number; total_krw: number }>;
  recent_delivered: Array<{
    id: string;
    order_number: string;
    user_id: string;
    total_krw: number;
    service_fee: number;
    created_at: string;
  }>;
}

export default function AdminSettlementPage() {
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [data, setData] = useState<SettlementData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // 파트너 거래 조건 (구매 수수료율·제휴 환급율·B2B 협의 메모). 비율 입력 칸은 % 단위 문자열
  const [terms, setTerms] = useState<PartnerTerms>(DEFAULT_PARTNER_TERMS);
  const [termsOpen, setTermsOpen] = useState(false);
  const [termsForm, setTermsForm] = useState({ fee: '5', purchaseRebate: '2', shippingRebate: '4', active: false, note: '', krFee: '', krNotice: '', krInbound: '' });
  const [savingTerms, setSavingTerms] = useState(false);
  const pct = (rate: number) => String(Math.round(rate * 1000) / 10);

  useEffect(() => {
    fetch('/api/admin/partner-terms')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: PartnerTerms | null) => {
        if (json) setTerms(json);
      })
      .catch(() => {});
  }, []);

  const openTerms = () => {
    setTermsForm({
      fee: pct(terms.purchase_fee_rate),
      purchaseRebate: pct(terms.purchase_rebate_rate),
      shippingRebate: pct(terms.shipping_rebate_rate),
      active: terms.rebate_active,
      note: terms.b2b_note || '',
      krFee: terms.kr_release_base_fee !== null ? String(terms.kr_release_base_fee) : '',
      krNotice: terms.kr_storage_notice || '',
      krInbound: terms.kr_inbound_note || '',
    });
    setTermsOpen(true);
  };

  const saveTerms = async () => {
    setSavingTerms(true);
    try {
      const res = await fetch('/api/admin/partner-terms', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purchase_fee_rate: Number(termsForm.fee) / 100,
          purchase_rebate_rate: Number(termsForm.purchaseRebate) / 100,
          shipping_rebate_rate: Number(termsForm.shippingRebate) / 100,
          rebate_active: termsForm.active,
          b2b_note: termsForm.note,
          kr_release_base_fee: termsForm.krFee === '' ? null : Number(termsForm.krFee),
          kr_storage_notice: termsForm.krNotice,
          kr_inbound_note: termsForm.krInbound,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || '저장하지 못했습니다.');
      setTerms(json);
      setTermsOpen(false);
      toast.success('파트너 조건을 저장했습니다.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      setSavingTerms(false);
    }
  };

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/admin/settlement?year=${year}&month=${month}`);
        if (res.ok) {
          const json = await res.json();
          setData(json);
        }
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, [year, month]);

  function prevMonth() {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  }

  const summary = data?.summary ?? {
    total_orders: 0,
    total_krw: 0,
    total_service_fee: 0,
    cancelled_krw: 0,
    delivered_count: 0,
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-text-primary mb-6">정산 관리</h1>

      {/* Month navigation */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={prevMonth}
          className="p-2.5 rounded-[var(--radius-md)] border border-border hover:bg-surface-soft transition-colors"
        >
          <ChevronLeft className="w-4 h-4 text-text-secondary" />
        </button>
        <span className="text-base font-semibold text-text-primary w-28 text-center">
          {year}년 {month}월
        </span>
        <button
          onClick={nextMonth}
          className="p-2.5 rounded-[var(--radius-md)] border border-border hover:bg-surface-soft transition-colors"
        >
          <ChevronRight className="w-4 h-4 text-text-secondary" />
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-[var(--radius-lg)] p-5 shadow-card">
          <p className="text-xs text-text-tertiary mb-1">총 주문 금액</p>
          <p className="text-lg font-bold text-text-primary">
            {isLoading ? '—' : formatPrice(summary.total_krw)}
          </p>
        </div>
        <div className="bg-white rounded-[var(--radius-lg)] p-5 shadow-card">
          <p className="text-xs text-text-tertiary mb-1">서비스 수수료</p>
          <p className="text-lg font-bold text-text-primary">
            {isLoading ? '—' : formatPrice(summary.total_service_fee)}
          </p>
        </div>
        <div className="bg-white rounded-[var(--radius-lg)] p-5 shadow-card">
          <p className="text-xs text-text-tertiary mb-1">취소 금액</p>
          <p className="text-lg font-bold text-text-primary">
            {isLoading ? '—' : formatPrice(summary.cancelled_krw)}
          </p>
        </div>
        <div className="bg-white rounded-[var(--radius-lg)] p-5 shadow-card">
          <p className="text-xs text-text-tertiary mb-1">완료 주문 수</p>
          <p className="text-lg font-bold text-text-primary">
            {isLoading ? '—' : `${summary.delivered_count}건`}
          </p>
        </div>
      </div>

      {/* 배송대행사 비용 참고 */}
      <div className="bg-white rounded-[var(--radius-lg)] p-5 shadow-card mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="text-sm font-semibold text-text-primary">배송대행사 비용 참고</h2>
          {!termsOpen && (
            <Button size="sm" variant="secondary" onClick={openTerms}>파트너 조건 수정</Button>
          )}
        </div>
        <p className="text-xs text-text-tertiary mb-4 leading-relaxed">
          이 달에 결제된 주문 기준의 추정치입니다. 실제 청구는 위안화 구매 금액과 배송대행사 견적을 따릅니다. 월 정산은 없고 예치금을 충전해 씁니다.
          {terms.rebate_active ? ' 제휴 환급이 적용 중입니다.' : ' 환급은 제휴가 확정된 뒤에 해당합니다.'}
        </p>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          {[
            { label: '구매 대상 상품 금액', value: summary.partner_purchase_krw ?? 0 },
            { label: `구매 수수료 예상 (${pct(terms.purchase_fee_rate)}%)`, value: Math.round((summary.partner_purchase_krw ?? 0) * terms.purchase_fee_rate) },
            { label: `${terms.rebate_active ? '' : '제휴 시 '}구매 환급 예상 (${pct(terms.purchase_rebate_rate)}%)`, value: Math.round((summary.partner_purchase_krw ?? 0) * terms.purchase_rebate_rate) },
            { label: `${terms.rebate_active ? '' : '제휴 시 '}배송비 환급 예상 (${pct(terms.shipping_rebate_rate)}%)`, value: Math.round((summary.partner_intl_krw ?? 0) * terms.shipping_rebate_rate) },
          ].map((row) => (
            <div key={row.label}>
              <dt className="text-xs text-text-tertiary mb-1">{row.label}</dt>
              <dd className="font-semibold text-text-primary">{isLoading ? '—' : formatPrice(row.value)}</dd>
            </div>
          ))}
        </dl>
        {terms.b2b_note && !termsOpen && (
          <div className="mt-4 p-3 rounded-[var(--radius-md)] bg-surface-soft text-sm">
            <p className="text-xs text-text-tertiary mb-1">B2B 협의 조건</p>
            <p className="text-text-secondary whitespace-pre-line break-words leading-relaxed">{terms.b2b_note}</p>
          </div>
        )}
        {termsOpen && (
          <div className="mt-5 pt-5 border-t border-border-light">
            <p className="text-xs text-text-tertiary mb-3 leading-relaxed">
              배송대행사와 협의한 값을 넣어 주세요. 구매 수수료율은 주문 관리의 견적 계산기에도 바로 반영됩니다. 고객 화면과 상담 AI에는 보이지 않습니다.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {([
                ['fee', '구매 수수료 (%)'],
                ['purchaseRebate', '구매 비용 환급 (%)'],
                ['shippingRebate', '배송 비용 환급 (%)'],
              ] as const).map(([key, label]) => (
                <div key={key}>
                  <label htmlFor={`terms-${key}`} className="block text-xs text-text-tertiary mb-1">{label}</label>
                  <input
                    id={`terms-${key}`}
                    inputMode="decimal"
                    value={termsForm[key]}
                    onChange={(e) => setTermsForm((prev) => ({ ...prev, [key]: e.target.value.replace(/[^0-9.]/g, '').slice(0, 5) }))}
                    className="w-full min-h-11 px-3 py-2 text-base border border-border rounded-[var(--radius-sm)] bg-white focus:outline-none focus:border-ink"
                  />
                </div>
              ))}
            </div>
            <label htmlFor="terms-active" className="flex items-center gap-2.5 min-h-11 mt-2 text-sm text-text-primary cursor-pointer">
              <input
                id="terms-active"
                type="checkbox"
                checked={termsForm.active}
                onChange={(e) => setTermsForm((prev) => ({ ...prev, active: e.target.checked }))}
                className="w-5 h-5 accent-[var(--color-primary)]"
              />
              제휴 환급이 확정되어 적용 중
            </label>
            <label htmlFor="terms-note" className="block text-xs text-text-tertiary mt-2 mb-1">B2B 협력 단가 · 대량/정기 물량 조건 메모</label>
            <textarea
              id="terms-note"
              rows={4}
              value={termsForm.note}
              onChange={(e) => setTermsForm((prev) => ({ ...prev, note: e.target.value.slice(0, 2000) }))}
              placeholder="예: 월 출고 500kg 이상이면 해운 kg당 ○○원, 2027-01-01부터 적용"
              className="w-full px-3 py-2 text-base border border-border rounded-[var(--radius-sm)] bg-white focus:outline-none focus:border-ink"
            />
            <p className="text-sm font-semibold text-text-primary mt-5 mb-1">한국 창고(군포) 보관 조건</p>
            <p className="text-xs text-text-tertiary mb-3 leading-relaxed">동백과 정해지면 넣어 주세요. 기본 출고비는 국내 출고 신청의 견적 칸에 미리 채워지고, 고객 안내 문구는 체크아웃과 주문 상세에 그대로 보입니다.</p>
            <label htmlFor="terms-kr-fee" className="block text-xs text-text-tertiary mb-1">국내 출고 1건 기본 출고비 (원)</label>
            <input
              id="terms-kr-fee"
              inputMode="numeric"
              value={termsForm.krFee}
              onChange={(e) => setTermsForm((prev) => ({ ...prev, krFee: e.target.value.replace(/\D/g, '').slice(0, 8) }))}
              placeholder="정해지지 않았으면 비워 두세요"
              className="w-full sm:w-64 min-h-11 px-3 py-2 text-base border border-border rounded-[var(--radius-sm)] bg-white focus:outline-none focus:border-ink"
            />
            <label htmlFor="terms-kr-notice" className="block text-xs text-text-tertiary mt-3 mb-1">고객에게 보이는 보관료 · 출고비 안내</label>
            <textarea
              id="terms-kr-notice"
              rows={2}
              value={termsForm.krNotice}
              onChange={(e) => setTermsForm((prev) => ({ ...prev, krNotice: e.target.value.slice(0, 500) }))}
              placeholder="예: 입고 후 30일 무료, 이후 파렛트당 하루 ○○원. 출고 1건당 기본 ○○원 + 택배비"
              className="w-full px-3 py-2 text-base border border-border rounded-[var(--radius-sm)] bg-white focus:outline-none focus:border-ink"
            />
            <label htmlFor="terms-kr-inbound" className="block text-xs text-text-tertiary mt-3 mb-1">창고 입고 처리 메모 (내부용: 수취인·주소 표기 방법 등)</label>
            <textarea
              id="terms-kr-inbound"
              rows={2}
              value={termsForm.krInbound}
              onChange={(e) => setTermsForm((prev) => ({ ...prev, krInbound: e.target.value.slice(0, 1000) }))}
              className="w-full px-3 py-2 text-base border border-border rounded-[var(--radius-sm)] bg-white focus:outline-none focus:border-ink"
            />
            {/* 왼쪽 정렬: 모바일에서 오른쪽 아래 상담 버튼에 가리지 않게 */}
            <div className="flex gap-2 mt-3">
              <Button size="sm" onClick={saveTerms} isLoading={savingTerms}>저장</Button>
              <Button size="sm" variant="ghost" onClick={() => setTermsOpen(false)} disabled={savingTerms}>취소</Button>
            </div>
          </div>
        )}
      </div>

      {/* Status breakdown */}
      <div className="bg-white rounded-[var(--radius-lg)] p-5 shadow-card mb-6">
        <h2 className="text-sm font-semibold text-text-primary mb-4">상태별 현황</h2>
        {!data || Object.keys(data.by_status).length === 0 ? (
          <p className="text-text-tertiary text-sm text-center py-6">데이터가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-soft">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap text-left font-medium text-text-tertiary">상태</th>
                  <th className="px-4 py-3 whitespace-nowrap text-left font-medium text-text-tertiary">주문 수</th>
                  <th className="px-4 py-3 whitespace-nowrap text-left font-medium text-text-tertiary">총 금액</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {Object.entries(data.by_status).map(([status, info]) => (
                  <tr key={status} className="hover:bg-surface-soft">
                    <td className="px-4 py-3 whitespace-nowrap">
                      {getSourcingStatusLabel(status as SourcingOrderStatus)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{info.count}건</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatPrice(info.total_krw)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent delivered orders */}
      <div className="bg-white rounded-[var(--radius-lg)] p-5 shadow-card">
        <h2 className="text-sm font-semibold text-text-primary mb-4">최근 완료 주문</h2>
        {!data || data.recent_delivered.length === 0 ? (
          <p className="text-text-tertiary text-sm text-center py-6">완료된 주문이 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-soft">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap text-left font-medium text-text-tertiary">주문번호</th>
                  <th className="px-4 py-3 whitespace-nowrap text-left font-medium text-text-tertiary">상품금액</th>
                  <th className="px-4 py-3 whitespace-nowrap text-left font-medium text-text-tertiary">수수료</th>
                  <th className="px-4 py-3 whitespace-nowrap text-left font-medium text-text-tertiary">날짜</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {data.recent_delivered.map((order) => (
                  <tr key={order.id} className="hover:bg-surface-soft">
                    <td className="px-4 py-3 whitespace-nowrap font-medium">{order.order_number}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatPrice(order.total_krw)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatPrice(order.service_fee)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-text-tertiary">{formatDate(order.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
