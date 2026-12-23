'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { CreditCard, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import { formatDate, formatPrice } from '@/lib/utils';
import { DOMESTIC_CARRIERS, PARTNER_STORAGE_DAYS, SHIPPING_METHODS, getDomesticCarrier } from '@/lib/fulfillment';
import { payForOrder, type PayMethod } from '@/lib/checkout-payment';
import { createClient } from '@/lib/supabase';
import {
  RELEASE_STATUS_LABEL,
  STOCK_LOCATIONS,
  canRequestRelease,
  getStockLocation,
  releasePaymentId,
  remainingStock,
  type StockRelease,
} from '@/lib/stock-release';
import type { SourcingOrder } from '@/types';

const FIELD = 'w-full min-h-11 px-3 py-2 text-base md:text-sm border border-border rounded-[var(--radius-sm)] bg-white focus:outline-none focus:border-ink';
const LABEL = 'block text-xs text-text-tertiary mb-1';

/**
 * 주문 상세의 "보관 재고 · 출고 신청" 카드 (물류센터 보관 후 나눠 받기 주문).
 * 남은 수량 안에서 받을 수량·배송지를 정해 신청하고, 견적이 나오면 그 출고분의 운송비를 결제한다.
 */
export default function StockReleasePanel({ order }: { order: SourcingOrder }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const queryKey = ['stock-releases', order.id];
  const { data: releases = [], isLoading, isError, refetch } = useQuery<StockRelease[]>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/sourcing/orders/${order.id}/releases`);
      if (!res.ok) throw new Error('load failed');
      return res.json();
    },
  });

  // 한국 창고 보관료·출고비 안내 (관리자가 적어 둔 문구)
  const { data: storageInfo } = useQuery<{ kr_storage_notice: string | null }>({
    queryKey: ['storage-info'],
    queryFn: async () => {
      const res = await fetch('/api/sourcing/storage-info');
      return res.ok ? res.json() : { kr_storage_notice: null };
    },
    enabled: order.stock_location === 'kr',
    staleTime: 5 * 60_000,
  });

  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [method, setMethod] = useState<'sea' | 'air'>(order.shipping_method === 'air' ? 'air' : 'sea');
  const [note, setNote] = useState('');
  const [editAddress, setEditAddress] = useState(false);
  const [address, setAddress] = useState({
    name: order.shipping_address?.name || '',
    phone: order.shipping_address?.phone || '',
    postal_code: order.shipping_address?.postal_code || '',
    address: order.shipping_address?.address || '',
    detail_address: order.shipping_address?.detail_address || '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [payMethod, setPayMethod] = useState<PayMethod>('CARD');
  const [payingId, setPayingId] = useState<string | null>(null);

  const location = getStockLocation(order.stock_location);
  const domestic = location === 'kr';
  const feeLabel = STOCK_LOCATIONS[location].feeLabel;
  const left = remainingStock(order.items, releases);
  const totalLeft = left.reduce((sum, n) => sum + n, 0);
  const open = canRequestRelease(order);
  const requested = order.items.reduce((sum, _item, i) => sum + (Number(quantities[i]) || 0), 0);

  const submit = async () => {
    const items = order.items
      .map((_item, index) => ({ index, quantity: Math.floor(Number(quantities[index]) || 0) }))
      .filter((line) => line.quantity > 0);
    if (!items.length) {
      toast.error('출고할 수량을 입력해주세요.');
      return;
    }
    const over = items.find((line) => line.quantity > left[line.index]);
    if (over) {
      toast.error(`남은 수량(${left[over.index]}개)보다 많이 입력했습니다.`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/sourcing/orders/${order.id}/releases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, shipping_method: domestic ? 'sea' : method, note, ...(editAddress ? { shipping_address: address } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '출고 신청을 접수하지 못했습니다.');
      toast.success('출고를 신청했습니다. 견적이 나오면 알려 드립니다.');
      setQuantities({});
      setNote('');
      await queryClient.invalidateQueries({ queryKey });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '출고 신청을 접수하지 못했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = async (release: StockRelease) => {
    if (!window.confirm(`${release.release_no}차 출고 신청을 취소할까요?`)) return;
    const res = await fetch(`/api/sourcing/orders/${order.id}/releases?release_id=${release.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || '출고 신청을 취소하지 못했습니다.');
    } else {
      toast.success('출고 신청을 취소했습니다.');
    }
    await queryClient.invalidateQueries({ queryKey });
  };

  // 출고분 운송비 결제 — 국제운송비 결제와 같이 주문 접수 중단과 무관하게 열려 있다
  const pay = async (release: StockRelease) => {
    if (release.status !== 'quoted' || !release.fee_krw) return;
    setPayingId(release.id);
    try {
      const { data } = await createClient().auth.getUser();
      const result = await payForOrder(
        {
          order_number: order.order_number,
          paymentId: releasePaymentId(order.order_number, release.release_no),
          amount: release.fee_krw,
          orderName: `보관 상품 ${release.release_no}차 ${domestic ? '국내 출고비' : '출고 운송비'} (${order.order_number})`.slice(0, 100),
        },
        {
          payMethod,
          source: 'release',
          customer: {
            fullName: release.shipping_address.name || order.shipping_address?.name,
            phoneNumber: release.shipping_address.phone || order.shipping_address?.phone,
            email: data.user?.email || undefined,
          },
        }
      );
      if (result.status === 'paid') {
        router.push(`/checkout/success?orderId=${order.order_number}&confirmed=1&kind=release`);
        return;
      }
      toast.error(result.message);
      if (result.status === 'unconfirmed') refetch();
    } catch (e) {
      console.error('[order] release payment error:', e);
      toast.error('결제 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="bg-white border border-border rounded-[var(--radius-lg)] p-6 mb-6">
      <h2 className="text-sm font-semibold mb-1">보관 재고 · 출고 신청</h2>
      <p className="text-xs text-text-secondary leading-relaxed mb-4">
        {domestic
          ? '이 주문은 통관 뒤 한국 창고에 보관해 두고 나눠 받는 주문입니다. 받을 수량만큼 출고를 신청하면 국내 출고비(택배비·작업비) 견적을 올려 드리고, 결제하시면 국내 택배로 보냅니다.'
          : `이 주문은 중국 물류센터에 보관해 두고 나눠 받는 주문입니다. 받을 수량만큼 출고를 신청하면 그 출고분의 국제운송비 견적을 올려 드리고, 결제하시면 출고됩니다. 보관은 입고일부터 ${PARTNER_STORAGE_DAYS.stocked}일까지입니다.`}
      </p>

      {domestic && storageInfo?.kr_storage_notice && (
        <p className="text-xs text-text-secondary leading-relaxed mb-4 p-3 rounded-[var(--radius-sm)] bg-surface-soft whitespace-pre-line break-words">{storageInfo.kr_storage_notice}</p>
      )}
      <ul className="divide-y divide-border-light border-y border-border-light">
        {order.items.map((item, i) => (
          <li key={i} className="py-3 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-text-primary line-clamp-2">{item.title}</p>
              <p className="text-xs text-text-tertiary mt-0.5">
                {item.sku_name ? `${item.sku_name} · ` : ''}주문 {item.quantity.toLocaleString('ko-KR')}개 · 남은 수량 <span className="font-semibold text-text-primary">{left[i].toLocaleString('ko-KR')}개</span>
              </p>
            </div>
            {open && left[i] > 0 && (
              <div className="w-24 flex-shrink-0">
                <label htmlFor={`release-qty-${i}`} className="sr-only">{item.title} 출고 수량</label>
                <input
                  id={`release-qty-${i}`}
                  inputMode="numeric"
                  value={quantities[i] ?? ''}
                  onChange={(e) => setQuantities((prev) => ({ ...prev, [i]: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                  placeholder="0"
                  aria-describedby={`release-max-${i}`}
                  className={`${FIELD} text-right`}
                />
                <button
                  type="button"
                  id={`release-max-${i}`}
                  onClick={() => setQuantities((prev) => ({ ...prev, [i]: String(left[i]) }))}
                  className="block w-full text-right text-xs text-text-tertiary hover:text-primary mt-1 py-1"
                >
                  전부 ({left[i].toLocaleString('ko-KR')})
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {!open ? (
        <p className="text-sm text-text-secondary mt-4" role="status">
          {order.status === 'delivered' || order.status === 'cancelled'
            ? '이 주문은 출고 신청이 끝났습니다.'
            : domestic
              ? '상품이 통관을 마치고 한국 창고에 들어오면 여기에서 출고를 신청할 수 있습니다. 입고되면 알림을 보내 드립니다.'
              : '상품이 물류센터에 입고되어 검수가 끝나면 여기에서 출고를 신청할 수 있습니다. 입고되면 알림을 보내 드립니다.'}
        </p>
      ) : totalLeft === 0 ? (
        <p className="text-sm text-text-secondary mt-4" role="status">보관 중인 수량을 모두 신청했습니다.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {!domestic && (
          <fieldset>
            <legend className={LABEL}>국제 배송 방식</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['sea', 'air'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={method === value}
                  onClick={() => setMethod(value)}
                  className={`min-h-11 px-3 border rounded-[var(--radius-sm)] text-sm bg-white transition-colors ${
                    method === value ? 'border-ink text-ink font-semibold' : 'border-border text-text-secondary hover:border-ink'
                  }`}
                >
                  {SHIPPING_METHODS[value].label} <span className="text-xs font-normal text-text-tertiary">{SHIPPING_METHODS[value].leadTime}</span>
                </button>
              ))}
            </div>
          </fieldset>
          )}

          <div className="text-sm">
            <p className={LABEL}>받는 곳</p>
            {!editAddress ? (
              <div className="flex items-start justify-between gap-3">
                <p className="text-text-secondary leading-relaxed min-w-0 break-words">
                  {address.name} · {address.phone}
                  <br />
                  {address.postal_code ? `(${address.postal_code}) ` : ''}{address.address} {address.detail_address}
                </p>
                <button type="button" onClick={() => setEditAddress(true)} className="flex-shrink-0 min-h-11 px-3 text-xs font-medium text-text-primary border border-border rounded-[var(--radius-sm)] hover:border-ink transition-colors">
                  다른 주소로
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label htmlFor="release-name" className={LABEL}>받는 분</label>
                  <input id="release-name" autoComplete="name" value={address.name} onChange={(e) => setAddress({ ...address, name: e.target.value.slice(0, 50) })} className={FIELD} />
                </div>
                <div>
                  <label htmlFor="release-phone" className={LABEL}>연락처</label>
                  <input id="release-phone" type="tel" autoComplete="tel" value={address.phone} onChange={(e) => setAddress({ ...address, phone: e.target.value.slice(0, 20) })} className={FIELD} />
                </div>
                <div>
                  <label htmlFor="release-postal" className={LABEL}>우편번호 (5자리)</label>
                  <input id="release-postal" inputMode="numeric" autoComplete="postal-code" value={address.postal_code} onChange={(e) => setAddress({ ...address, postal_code: e.target.value.replace(/\D/g, '').slice(0, 5) })} className={FIELD} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="release-address" className={LABEL}>주소</label>
                  <input id="release-address" autoComplete="street-address" value={address.address} onChange={(e) => setAddress({ ...address, address: e.target.value.slice(0, 200) })} className={FIELD} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="release-detail" className={LABEL}>상세 주소</label>
                  <input id="release-detail" value={address.detail_address} onChange={(e) => setAddress({ ...address, detail_address: e.target.value.slice(0, 200) })} className={FIELD} />
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="release-note" className={LABEL}>요청사항 (선택)</label>
            <input id="release-note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder="예: 상자를 나눠 포장해 주세요" className={FIELD} />
          </div>

          <Button className="w-full" size="lg" onClick={submit} isLoading={submitting} disabled={requested === 0}>
            {requested > 0 ? `${requested.toLocaleString('ko-KR')}개 출고 신청` : '출고할 수량을 입력해 주세요'}
          </Button>
        </div>
      )}

      {/* 신청 내역 */}
      {isLoading ? (
        <p className="text-xs text-text-tertiary mt-5">출고 신청 내역을 불러오는 중…</p>
      ) : isError ? (
        <div className="mt-5 text-sm" role="alert">
          <p className="text-text-secondary mb-2">출고 신청 내역을 불러오지 못했습니다.</p>
          <Button size="sm" variant="secondary" onClick={() => refetch()}>다시 시도</Button>
        </div>
      ) : releases.length > 0 ? (
        <div className="mt-6">
          <h3 className="text-sm font-semibold mb-2">출고 신청 내역</h3>
          <ul className="space-y-3">
            {[...releases].reverse().map((release) => {
              const carrier = DOMESTIC_CARRIERS[getDomesticCarrier(release.domestic_carrier)];
              return (
                <li key={release.id} className={`p-4 border rounded-[var(--radius-md)] text-sm ${release.status === 'quoted' ? 'border-primary/30 bg-primary-5' : release.status === 'cancelled' ? 'border-border opacity-60' : 'border-border'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-text-primary">{release.release_no}차 출고</p>
                    <span className={`text-xs font-medium ${release.status === 'quoted' ? 'text-primary-active' : release.status === 'cancelled' ? 'text-text-tertiary' : 'text-text-secondary'}`}>
                      {RELEASE_STATUS_LABEL[release.status]}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-xs text-text-secondary">
                    {release.items.map((line) => (
                      <li key={line.index} className="break-words">
                        {order.items[line.index]?.title ?? '상품'}
                        {order.items[line.index]?.sku_name ? ` (${order.items[line.index]?.sku_name})` : ''} × {line.quantity.toLocaleString('ko-KR')}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-text-tertiary mt-2 break-words">
                    {formatDate(release.created_at)} 신청 · {domestic ? '국내 택배' : SHIPPING_METHODS[release.shipping_method].label} · {release.shipping_address.name} · {release.shipping_address.address} {release.shipping_address.detail_address}
                  </p>

                  {release.status === 'requested' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                      <p className="text-xs text-text-secondary">무게·부피를 확인해 {domestic ? '국내 출고비' : '운송비'} 견적을 올려 드립니다.</p>
                      <button type="button" onClick={() => cancel(release)} className="min-h-11 px-3 text-xs text-text-secondary underline underline-offset-2 hover:text-text-primary">
                        신청 취소
                      </button>
                    </div>
                  )}

                  {release.status === 'quoted' && release.fee_krw && (
                    <div className="mt-3">
                      <div className="flex justify-between gap-3">
                        <span className="text-text-secondary">{feeLabel}</span>
                        <span className="font-bold text-primary-active">{formatPrice(release.fee_krw)}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-3 mb-3">
                        {([['CARD', '카드결제', CreditCard], ['EASY_PAY', '간편결제', Wallet]] as const).map(([value, label, Icon]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={payMethod === value}
                            onClick={() => setPayMethod(value)}
                            className={`flex items-center justify-center gap-1.5 min-h-11 border rounded-[var(--radius-sm)] text-sm font-medium bg-white transition-colors ${
                              payMethod === value ? 'border-ink text-ink' : 'border-border text-text-secondary hover:border-ink'
                            }`}
                          >
                            <Icon className="w-4 h-4" /> {label}
                          </button>
                        ))}
                      </div>
                      <Button className="w-full" size="lg" onClick={() => pay(release)} isLoading={payingId === release.id} disabled={!!payingId && payingId !== release.id}>
                        {formatPrice(release.fee_krw)} 결제하기
                      </Button>
                      <button type="button" onClick={() => cancel(release)} className="block mx-auto min-h-11 px-3 mt-1 text-xs text-text-secondary underline underline-offset-2 hover:text-text-primary">
                        이 출고 신청 취소
                      </button>
                    </div>
                  )}

                  {(release.status === 'paid' || release.status === 'shipped') && release.fee_krw ? (
                    <p className="text-xs text-text-secondary mt-3">
                      {feeLabel} {formatPrice(release.fee_krw)} 결제 완료{release.paid_at ? ` · ${formatDate(release.paid_at)}` : ''}
                    </p>
                  ) : null}

                  {release.tracking_number && (
                    <div className="mt-2 p-3 bg-surface-soft rounded-[var(--radius-sm)] flex flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0">
                        <span className="text-text-tertiary">{carrier.label} 운송장 </span>
                        <span className="font-medium break-all select-all">{release.tracking_number}</span>
                      </p>
                      {carrier.trackingUrl && (
                        <a
                          href={carrier.trackingUrl(release.tracking_number)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center min-h-11 px-3 rounded-[var(--radius-sm)] border border-border text-xs font-medium text-text-primary hover:bg-white transition-colors"
                        >
                          배송 조회
                        </a>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
