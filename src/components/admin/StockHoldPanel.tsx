'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import { formatDate, formatPrice } from '@/lib/utils';
import { DOMESTIC_CARRIERS, PARTNER_STORAGE_DAYS, SHIPPING_METHODS, type DomesticCarrier } from '@/lib/fulfillment';
import { RELEASE_STATUS_LABEL, getStockLocation, remainingStock, type StockRelease } from '@/lib/stock-release';
import { DEFAULT_PARTNER_TERMS, type PartnerTerms } from '@/lib/intl-rates';
import type { SourcingOrder } from '@/types';

const FIELD = 'w-full min-h-10 px-3 py-2 text-sm border border-border rounded-[var(--radius-sm)] bg-white focus:outline-none focus:border-ink';

/** 응답 본문의 error 를 꺼내 보여 준다 */
async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => ({}));
  return (data as { error?: string }).error || fallback;
}

/**
 * 관리자 주문 창의 "물류센터 보관" 상자.
 * 상품별 재고번호(파트너 재고 등록 뒤에 나오는 번호)를 적어 두고, 고객 출고 신청마다 운송비 견적 → 결제 확인 → 출고 신청서 → 운송장 순으로 처리한다.
 */
export default function StockHoldPanel({ order, onItemsSaved }: { order: SourcingOrder; onItemsSaved?: (items: SourcingOrder['items']) => void }) {
  const queryClient = useQueryClient();
  const queryKey = ['admin-stock-releases', order.id];
  const { data: releases = [], isLoading, isError } = useQuery<StockRelease[]>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/admin/stock-releases?order_id=${order.id}`);
      if (!res.ok) throw new Error('load failed');
      return res.json();
    },
  });

  // 한국 창고 보관 조건 (정산 화면의 파트너 조건): 기본 출고비와 입고 처리 메모
  const { data: partnerTerms } = useQuery<PartnerTerms>({
    queryKey: ['admin-partner-terms'],
    queryFn: async () => {
      const res = await fetch('/api/admin/partner-terms');
      return res.ok ? res.json() : DEFAULT_PARTNER_TERMS;
    },
  });

  const [stockNos, setStockNos] = useState<string[]>(() => order.items.map((item) => item.stock_no || ''));
  const [fees, setFees] = useState<Record<string, string>>({});
  const [trackings, setTrackings] = useState<Record<string, string>>({});
  const [carriers, setCarriers] = useState<Record<string, DomesticCarrier>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setStockNos(order.items.map((item) => item.stock_no || ''));
  }, [order.id, order.items]);

  const domestic = getStockLocation(order.stock_location) === 'kr';
  const left = remainingStock(order.items, releases);
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const saveStockNos = async () => {
    setBusy('stock');
    try {
      const res = await fetch('/api/admin/stock-releases', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: order.id, stock_nos: stockNos }),
      });
      if (!res.ok) throw new Error(await readError(res, '재고번호를 저장하지 못했습니다.'));
      const data = await res.json();
      onItemsSaved?.(data.items);
      toast.success('재고번호를 저장했습니다.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '재고번호를 저장하지 못했습니다.');
    } finally {
      setBusy(null);
    }
  };

  const patch = async (release: StockRelease, body: Record<string, unknown>, done: string) => {
    setBusy(release.id);
    try {
      const res = await fetch(`/api/admin/stock-releases/${release.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await readError(res, '저장하지 못했습니다.'));
      toast.success(done);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      setBusy(null);
    }
  };

  const exportSheet = async (ids: string[]) => {
    setBusy('export');
    try {
      const res = await fetch('/api/admin/stock-releases/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error(await readError(res, '출고 신청서를 만들지 못했습니다.'));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ddalkkak-dongbag-${domestic ? 'domestic' : 'stock'}-release-${order.order_number}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('출고 신청서를 내려받았습니다.');
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '출고 신청서를 만들지 못했습니다.');
    } finally {
      setBusy(null);
    }
  };

  const exportable = releases.filter((r) => r.status === 'paid' || r.status === 'shipped');
  // 출고 대기(결제 완료) 신청이 있으면 그것만, 없으면 이미 출고한 것까지 다시 내려받는다
  const waiting = exportable.filter((r) => r.status === 'paid');

  return (
    <div className="mt-3 p-3 rounded-[var(--radius-md)] bg-surface-soft">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <p className="text-sm font-semibold text-ink">{domestic ? '한국 창고(군포) 보관 (국내 나눠 출고)' : '중국 물류센터 보관 (나눠 출고)'}</p>
        {exportable.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => exportSheet((waiting.length ? waiting : exportable).map((r) => r.id))} isLoading={busy === 'export'}>
            {domestic ? '국내 출고 요청서 내려받기' : '출고 신청서 내려받기'}
          </Button>
        )}
      </div>

      <ul className="space-y-2">
        {order.items.map((item, i) => (
          <li key={i} className={`grid grid-cols-1 gap-2 items-center ${domestic ? '' : 'sm:grid-cols-[1fr_9rem]'}`}>
            <div className="min-w-0 text-xs text-text-secondary">
              <p className="line-clamp-1 text-ink">{item.title}</p>
              <p>
                {item.sku_name ? `${item.sku_name} · ` : ''}주문 {item.quantity.toLocaleString('ko-KR')}개 · 보관 중 {left[i].toLocaleString('ko-KR')}개
              </p>
            </div>
            {!domestic && (
            <input
              aria-label={`${item.title} 재고번호`}
              value={stockNos[i] ?? ''}
              onChange={(e) => setStockNos((prev) => prev.map((v, idx) => (idx === i ? e.target.value.slice(0, 30) : v)))}
              placeholder="재고번호 (S…)"
              autoComplete="off"
              className={FIELD}
            />
            )}
          </li>
        ))}
      </ul>
      {!domestic && (
        <div className="flex justify-end mt-2">
          <Button size="sm" variant="secondary" onClick={saveStockNos} isLoading={busy === 'stock'}>재고번호 저장</Button>
        </div>
      )}

      <p className="text-xs font-semibold text-ink mt-3 mb-1">출고 신청</p>
      {isLoading ? (
        <p className="text-xs text-text-tertiary">불러오는 중…</p>
      ) : isError ? (
        <p className="text-xs text-danger" role="alert">출고 신청을 불러오지 못했습니다. 창을 닫았다가 다시 열어 주세요.</p>
      ) : releases.length === 0 ? (
        <p className="text-xs text-text-tertiary">아직 출고 신청이 없습니다. 단계를 {domestic ? '“국내 배송”(= 한국 창고 입고)' : '“물류센터 입고·검수”'}로 저장하면 고객이 주문 상세에서 신청할 수 있습니다.</p>
      ) : (
        <ul className="space-y-3">
          {releases.map((release) => {
            const fee = fees[release.id] ?? (release.fee_krw ? String(release.fee_krw) : domestic && partnerTerms?.kr_release_base_fee ? String(partnerTerms.kr_release_base_fee) : '');
            const tracking = trackings[release.id] ?? (release.tracking_number || '');
            const carrier = carriers[release.id] ?? ((release.domestic_carrier as DomesticCarrier) || 'cj');
            const unpaid = release.status === 'requested' || release.status === 'quoted';
            return (
              <li key={release.id} className={`p-3 bg-white border border-border rounded-[var(--radius-sm)] text-xs text-text-secondary space-y-2 ${release.status === 'cancelled' ? 'opacity-60' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">
                    {release.release_no}차 출고 <span className="font-normal text-text-secondary">· {RELEASE_STATUS_LABEL[release.status]}</span>
                  </p>
                  <span className="text-text-tertiary">{formatDate(release.created_at)} 신청 · {domestic ? '국내 택배' : SHIPPING_METHODS[release.shipping_method].label}</span>
                </div>
                <ul className="space-y-0.5">
                  {release.items.map((line) => (
                    <li key={line.index} className="break-words">
                      {order.items[line.index]?.title ?? '상품'} {order.items[line.index]?.sku_name ? `(${order.items[line.index]?.sku_name})` : ''} × {line.quantity.toLocaleString('ko-KR')}
                      {!domestic && !order.items[line.index]?.stock_no && release.status !== 'cancelled' && <span className="text-danger"> · 재고번호 없음</span>}
                    </li>
                  ))}
                </ul>
                <p className="break-words">
                  {release.shipping_address.name} · {release.shipping_address.phone} · ({release.shipping_address.postal_code}) {release.shipping_address.address} {release.shipping_address.detail_address}
                </p>
                {release.note && <p className="whitespace-pre-line break-words">요청: {release.note}</p>}

                {unpaid && (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[9rem]">
                      <label htmlFor={`release-fee-${release.id}`} className="block mb-1 text-text-tertiary">{domestic ? '국내 출고비 견적 (원)' : '운송비 견적 (원)'}</label>
                      <input
                        id={`release-fee-${release.id}`}
                        inputMode="numeric"
                        value={fee}
                        onChange={(e) => setFees((prev) => ({ ...prev, [release.id]: e.target.value.replace(/\D/g, '').slice(0, 9) }))}
                        placeholder="예: 35000"
                        className={FIELD}
                      />
                    </div>
                    <Button size="sm" onClick={() => patch(release, { fee_krw: Number(fee) }, '견적을 저장하고 고객에게 알렸습니다.')} disabled={!fee || Number(fee) <= 0} isLoading={busy === release.id}>
                      견적 저장
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`${release.release_no}차 출고 신청을 취소할까요? 수량은 보관 재고로 돌아갑니다.`)) patch(release, { cancel: true }, '출고 신청을 취소했습니다.');
                      }}
                      disabled={busy === release.id}
                    >
                      신청 취소
                    </Button>
                  </div>
                )}

                {(release.status === 'paid' || release.status === 'shipped') && (
                  <>
                    <p>
                      {domestic ? '출고비' : '운송비'} <span className="font-semibold text-ink">{formatPrice(release.fee_krw ?? 0)}</span> 결제 완료
                      {release.paid_at ? ` (${formatDate(release.paid_at)})` : ''}
                      {release.exported_at ? ` · 신청서 내려받음 ${formatDate(release.exported_at)}` : ' · 신청서 아직 안 내려받음'}
                    </p>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-32">
                        <label htmlFor={`release-carrier-${release.id}`} className="block mb-1 text-text-tertiary">택배사</label>
                        <select
                          id={`release-carrier-${release.id}`}
                          value={carrier}
                          onChange={(e) => setCarriers((prev) => ({ ...prev, [release.id]: e.target.value as DomesticCarrier }))}
                          className={FIELD}
                        >
                          {(Object.keys(DOMESTIC_CARRIERS) as DomesticCarrier[]).map((key) => (
                            <option key={key} value={key}>{DOMESTIC_CARRIERS[key].label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex-1 min-w-[9rem]">
                        <label htmlFor={`release-tracking-${release.id}`} className="block mb-1 text-text-tertiary">국내 운송장 번호</label>
                        <input
                          id={`release-tracking-${release.id}`}
                          value={tracking}
                          onChange={(e) => setTrackings((prev) => ({ ...prev, [release.id]: e.target.value.slice(0, 60) }))}
                          placeholder={domestic ? '국내 택배 운송장' : '통관 뒤 국내 택배 운송장'}
                          className={FIELD}
                        />
                      </div>
                      <Button size="sm" onClick={() => patch(release, { tracking_number: tracking, domestic_carrier: carrier }, '운송장을 저장하고 고객에게 알렸습니다.')} disabled={!tracking.trim()} isLoading={busy === release.id}>
                        운송장 저장
                      </Button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {domestic && partnerTerms?.kr_inbound_note && (
        <p className="text-xs text-text-secondary mt-3 p-2 rounded-[var(--radius-sm)] bg-white border border-border whitespace-pre-line break-words">
          <span className="font-semibold text-ink">창고 입고 처리 메모 </span>
          {partnerTerms.kr_inbound_note}
        </p>
      )}
      <ol className="text-xs text-text-tertiary mt-3 leading-relaxed list-decimal pl-5 space-y-0.5">
        {(domestic
          ? [
              '구매 주문서를 올리고, 통관 뒤 군포 3PL 창고에 넣어 보관해 달라고 동백에 알립니다. 주문서 센터 요청사항에 자동으로 적히지만, 수취 주소와 보관료 조건은 동백과 먼저 맞춰 주세요.',
              '국제운송비는 아래 견적 칸으로 전체 수량을 한 번에 견적·결제받습니다.',
              '창고에 들어오면 단계를 “국내 배송”으로 저장합니다. 고객 화면에는 “한국 창고 보관 중”으로 보이고 출고 신청이 열립니다.',
              '고객이 출고를 신청하면 택배비·작업비·보관료를 더해 국내 출고비를 견적합니다.',
              '결제되면 “국내 출고 요청서 내려받기”로 받은 파일을 동백에 카카오톡·이메일로 보냅니다.',
              '운송장을 저장합니다. 남은 수량이 0이 되어 마지막 출고가 도착하면 단계를 “배송 완료”로 바꿉니다.',
            ]
          : [
              '구매 주문서를 올릴 때 부가서비스에 105(입고후 재고전환)가 들어가 있는지 확인합니다.',
              '입고 뒤 동백 재고 목록의 재고번호를 위에 저장합니다.',
              '고객이 출고를 신청하면 그 수량의 무게·상자 크기로 운송비(사업자통관 수수료 포함)를 견적합니다. 이 주문에는 아래 “국제운송비 견적” 칸을 쓰지 않습니다.',
              '결제되면 “출고 신청서 내려받기”로 받은 파일을 동백 재고 → 재고 출고신청(엑셀)에 올립니다.',
              `국내 운송장을 저장합니다. 보관은 입고일부터 ${PARTNER_STORAGE_DAYS.stocked}일까지이고, 남은 수량이 0이 되어 마지막 출고가 도착하면 단계를 “배송 완료”로 바꿉니다.`,
            ]
        ).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}
