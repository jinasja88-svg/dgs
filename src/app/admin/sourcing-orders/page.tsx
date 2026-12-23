'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Download, ExternalLink } from 'lucide-react';
import { createClient } from '@/lib/supabase';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import StockHoldPanel from '@/components/admin/StockHoldPanel';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import { formatPrice, formatDate, formatDateShort, getSourcingStatusLabel } from '@/lib/utils';
import { DEFAULT_PARTNER_TERMS, formatRateLines, parseRateLines, quoteIntlShipping, quoteLcl, type IntlRate, type PartnerTerms } from '@/lib/intl-rates';
import { getRemoteFeeShortfall } from '@/lib/shipping';
import {
  CUSTOMER_NOTICE_TEMPLATES,
  DOMESTIC_CARRIERS,
  LARGE_CARGO_NOTICE,
  WAREHOUSE_ADDRESS_NOTICE,
  getDomesticCarrier,
  isWarehouseAddress,
  type DomesticCarrier,
  PARTNER_STORAGE_DAYS,
  PROGRESS_OPTIONS,
  SHIPPING_METHODS,
  getProgressLabel,
  isIntlPaymentDue,
  isShippingMethod,
  progressValue,
  type ShippingMethod,
} from '@/lib/fulfillment';
import { getImportNotices } from '@/lib/sourcing/import-rules';
import type { SourcingOrder, SourcingOrderStatus } from '@/types';

const STATUS_OPTIONS: SourcingOrderStatus[] = ['pending', 'paid', 'purchasing', 'shipping', 'delivered', 'cancelled'];

// ui/Input 과 같은 높이·모서리 (같은 줄에 나란히 놓인다)
const FIELD_CLASS =
  'w-full px-3.5 py-3 border border-hairline rounded-[var(--radius-sm)] text-base text-ink bg-canvas placeholder:text-muted-soft focus:outline-none focus:border-ink';

interface PendingRelease {
  id: string;
  release_no: number;
  status: 'requested' | 'paid';
  sourcing_orders: { order_number: string } | null;
}

/** 한국 창고(군포) 보관 주문이 창고에 들어와 있는 상태 (단계 '국내 배송' = 창고 입고) */
function krStocked(order: SourcingOrder): boolean {
  return !!order.stock_hold && order.stock_location === 'kr' && order.status === 'shipping' && order.fulfillment_stage === 'kr_delivery';
}

/** 관리자가 다음에 할 일 한 줄 */
function nextAction(order: SourcingOrder): string | null {
  if (order.status === 'paid') return order.exported_at ? '1688 주문 후 단계 변경' : '주문서 내보내기';
  if (krStocked(order)) return '보관 중 · 출고 신청 처리';
  if (order.status !== 'purchasing') return null;
  switch (order.fulfillment_stage) {
    case 'warehouse_in':
      return order.stock_hold && order.stock_location !== 'kr' ? '보관 중 · 출고 신청 처리' : '국제운송비 견적 입력';
    case 'quote_sent':
      return '고객 결제 대기';
    case 'quote_paid':
      return '출고 요청';
    default:
      return null;
  }
}

export default function AdminSourcingOrdersPage() {
  const [orders, setOrders] = useState<SourcingOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filterStatus, setFilterStatus] = useState<SourcingOrderStatus | ''>('');
  const [searchOrderNumber, setSearchOrderNumber] = useState('');
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [isExporting, setIsExporting] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState<SourcingOrder | null>(null);
  const [progress, setProgress] = useState('pending');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [cnTracking, setCnTracking] = useState('');
  const [partnerOrderNo, setPartnerOrderNo] = useState('');
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>('sea');
  const [weightKg, setWeightKg] = useState('');
  const [intlFee, setIntlFee] = useState('');
  const [inspectionResult, setInspectionResult] = useState<'' | 'ok' | 'issue'>('');
  const [inspectionNote, setInspectionNote] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [customerNotice, setCustomerNotice] = useState('');
  const [carrier, setCarrier] = useState<DomesticCarrier>('cj');
  // 국제운송비 요율표 (배송대행사 요금을 옮겨 적은 것) 와 상자 크기 — 견적 자동 계산용
  const [rates, setRates] = useState<IntlRate[]>([]);
  const [dims, setDims] = useState({ width: '', depth: '', height: '' });
  // 파트너 구매 수수료를 견적에 넣을지 (가격 정책에 따라 관리자가 고른다)
  const [includePurchaseFee, setIncludePurchaseFee] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [rateText, setRateText] = useState({ sea: '', air: '' });
  const [savingRates, setSavingRates] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoadError(false);
    let query = createClient()
      .from('sourcing_orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (filterStatus) query = query.eq('status', filterStatus);
    const { data, error } = await query;
    if (error) setLoadError(true);
    else setOrders((data ?? []) as unknown as SourcingOrder[]);
    setIsLoading(false);
  }, [filterStatus]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const loadRates = useCallback(async () => {
    const res = await fetch('/api/admin/shipping-rates').catch(() => null);
    if (!res?.ok) return;
    const data = await res.json().catch(() => ({}));
    setRates(Array.isArray(data.rates) ? data.rates.map((r: IntlRate) => ({ ...r, max_weight_kg: Number(r.max_weight_kg) })) : []);
  }, []);

  useEffect(() => {
    loadRates();
  }, [loadRates]);

  // 파트너 구매 수수료율 (정산 화면의 "파트너 조건"에서 고친다)
  const { data: partnerTerms } = useQuery<PartnerTerms>({
    queryKey: ['admin-partner-terms'],
    queryFn: async () => {
      const res = await fetch('/api/admin/partner-terms');
      return res.ok ? res.json() : DEFAULT_PARTNER_TERMS;
    },
  });
  const purchaseFeeRate = partnerTerms?.purchase_fee_rate ?? DEFAULT_PARTNER_TERMS.purchase_fee_rate;

  // 보관 재고 출고 신청 중 처리할 것 (견적 대기 · 결제 완료 후 출고 대기)
  const { data: pendingReleases = [] } = useQuery<PendingRelease[]>({
    queryKey: ['admin-stock-releases-pending'],
    queryFn: async () => {
      const res = await fetch('/api/admin/stock-releases');
      return res.ok ? res.json() : [];
    },
  });

  const openRates = () => {
    setRateText({ sea: formatRateLines(rates, 'sea'), air: formatRateLines(rates, 'air') });
    setRatesOpen(true);
  };

  const saveRates = async () => {
    const parsed = (['sea', 'air'] as const).map((method) => ({ method, ...parseRateLines(rateText[method], method) }));
    const bad = parsed.find((p) => p.badLines.length);
    if (bad) {
      toast.error(`${SHIPPING_METHODS[bad.method].label} ${bad.badLines[0]}번째 줄을 읽지 못했습니다. "무게, 금액" 형식으로 적어 주세요.`);
      return;
    }
    setSavingRates(true);
    const results = await Promise.all(
      parsed.map((p) =>
        fetch('/api/admin/shipping-rates', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ method: p.method, rates: p.rates }),
        }).catch(() => null)
      )
    );
    setSavingRates(false);
    if (results.some((r) => !r || !r.ok)) {
      toast.error('요율표를 저장하지 못했습니다. 잠시 후 다시 시도해주세요.');
      return;
    }
    toast.success('요율표를 저장했습니다.');
    setRatesOpen(false);
    loadRates();
  };

  // 이용 현황(/admin/activity/orders)이나 푸시 알림에서 주문번호로 들어오면 그 주문만 보이게
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) setSearchOrderNumber(q);
  }, []);

  const openEditModal = (order: SourcingOrder) => {
    setSelectedOrder(order);
    setProgress(progressValue(order));
    setTrackingNumber(order.tracking_number || '');
    setCnTracking(order.cn_tracking_number || '');
    setPartnerOrderNo(order.partner_order_no || '');
    setShippingMethod(isShippingMethod(order.shipping_method) ? order.shipping_method : 'sea');
    setWeightKg(order.weight_kg != null ? String(order.weight_kg) : '');
    setIntlFee(order.intl_shipping_fee != null ? String(order.intl_shipping_fee) : '');
    setInspectionResult(order.inspection_result || '');
    setInspectionNote(order.inspection_note || '');
    setAdminNote(order.admin_note || '');
    setCustomerNotice(order.customer_notice || '');
    setCarrier(getDomesticCarrier(order.domestic_carrier));
    setDims({ width: '', depth: '', height: '' });
  };

  const handleUpdate = async () => {
    if (!selectedOrder) return;
    setIsUpdating(true);

    // 단계 변경 시 고객 앱 푸시 발송까지 서버에서 처리
    const res = await fetch(`/api/admin/sourcing-orders/${selectedOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        progress,
        tracking_number: trackingNumber,
        cn_tracking_number: cnTracking,
        partner_order_no: partnerOrderNo,
        shipping_method: shippingMethod,
        weight_kg: weightKg,
        intl_shipping_fee: intlFee.trim() === '' ? null : Number(intlFee.replace(/[^\d.]/g, '')),
        inspection_result: inspectionResult || null,
        inspection_note: inspectionNote,
        admin_note: adminNote,
        customer_notice: customerNotice,
        domestic_carrier: carrier,
      }),
    }).catch(() => null);

    if (!res || !res.ok) {
      const data = res ? await res.json().catch(() => ({})) : {};
      toast.error(data.error || '저장하지 못했습니다. 잠시 후 다시 시도해주세요.');
    } else {
      const data = await res.json().catch(() => ({}));
      toast.success(data.pushSent ? '저장했습니다. 고객에게 알림을 보냈습니다.' : '저장했습니다.');
      setSelectedOrder(null);
      loadOrders();
    }
    setIsUpdating(false);
  };

  const filteredOrders = useMemo(
    () =>
      orders.filter(
        (o) => !searchOrderNumber || o.order_number.toLowerCase().includes(searchOrderNumber.trim().toLowerCase())
      ),
    [orders, searchOrderNumber]
  );

  // 로켓그로스 주문은 동백 로켓 엑셀대량등록 양식으로 한 건씩 내려받는다
  const handleRocketExport = async (id: string) => {
    setIsExporting(true);
    try {
      const res = await fetch('/api/admin/sourcing-orders/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [id], format: 'rocket' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || '주문서를 만들지 못했습니다.');
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'ddalkkak-dongbag-rocket.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('로켓그로스 주문서를 내려받았습니다.');
      loadOrders();
    } catch {
      toast.error('주문서를 만들지 못했습니다. 네트워크를 확인해주세요.');
    } finally {
      setIsExporting(false);
    }
  };

  const notExportedCount = orders.filter((o) => o.status === 'paid' && !o.exported_at).length;
  const quoteNeededCount = orders.filter((o) => o.status === 'purchasing' && o.fulfillment_stage === 'warehouse_in' && !(o.stock_hold && o.stock_location !== 'kr')).length;
  const quoteWaitingCount = orders.filter((o) => isIntlPaymentDue(o)).length;

  // 배송대행 파트너의 엑셀대량등록 양식(.xlsx) 또는 내부 확인용 CSV. 선택이 없으면 아직 내보내지 않은 결제 완료 주문 전부.
  const handleExport = async (format: 'partner' | 'csv' = 'partner') => {
    setIsExporting(true);
    try {
      const res = await fetch('/api/admin/sourcing-orders/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checked.size ? { ids: [...checked], format } : { format }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || '주문서를 만들지 못했습니다.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || (format === 'csv' ? 'ddalkkak-orders-check.csv' : 'ddalkkak-dongbag.xlsx');
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(
        format === 'csv'
          ? `주문 ${res.headers.get('X-Exported-Orders') || ''}건의 확인용 표를 내려받았습니다.`
          : `주문 ${res.headers.get('X-Exported-Orders') || ''}건의 주문서를 내려받았습니다. 통관품목 번호(L열)를 확인한 뒤 올려 주세요.${Number(res.headers.get('X-Skipped-Rocket-Orders')) > 0 ? ' 로켓그로스 주문은 주문 창에서 따로 내려받아 주세요.' : ''}`
      );
      if (format !== 'csv') {
        setChecked(new Set());
        loadOrders();
      }
    } catch {
      toast.error('주문서를 만들지 못했습니다. 네트워크를 확인해주세요.');
    } finally {
      setIsExporting(false);
    }
  };

  const toggleChecked = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectedNotices = selectedOrder
    ? selectedOrder.items.flatMap((item) => getImportNotices({ title: item.title }).map((n) => ({ ...n, item: item.title })))
    : [];
  const intlLocked = !!selectedOrder?.intl_paid_at;
  const boxDims = { width: Number(dims.width), depth: Number(dims.depth), height: Number(dims.height) };
  const isLcl = shippingMethod === 'lcl';
  const quote = isLcl ? null : quoteIntlShipping(rates, shippingMethod, Number(weightKg), boxDims);
  const lclQuote = isLcl ? quoteLcl(boxDims) : null;
  const hasRates = isLcl || rates.some((r) => r.method === shippingMethod);
  // 도서산간: 배송대행사 청구액이 주문 때 받은 할증보다 많으면 차액
  const remoteShortfall = selectedOrder ? getRemoteFeeShortfall(selectedOrder.shipping_address) : 0;
  const purchaseFee = selectedOrder && includePurchaseFee ? Math.round((selectedOrder.total_krw * purchaseFeeRate) / 10) * 10 : 0;
  // LCL 은 국내 구간이 화물 착불이라 도서산간 차액을 더하지 않는다
  const quoteTotal = lclQuote ? lclQuote.fee + purchaseFee : quote && quote.fee !== null ? quote.fee + remoteShortfall + purchaseFee : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-text-primary">소싱 주문 관리</h1>
        <div className="flex flex-wrap gap-2">
        <Button onClick={openRates} variant="tertiary">국제운송비 요율표</Button>
        <Button onClick={() => handleExport('csv')} disabled={isExporting || (!checked.size && !notExportedCount)} variant="tertiary">확인용 표 (CSV)</Button>
        <Button onClick={() => handleExport('partner')} isLoading={isExporting} disabled={!checked.size && !notExportedCount} variant="secondary">
          <Download className="w-4 h-4 mr-1.5" aria-hidden="true" />
          {checked.size ? `선택한 ${checked.size}건 주문서 내보내기` : `새 주문서 내보내기 (${notExportedCount}건)`}
        </Button>
        </div>
      </div>
      <p className="text-sm text-text-tertiary mb-5 leading-relaxed">
        결제 완료 주문을 동백 엑셀대량등록 양식(.xlsx)으로 내려받아 배송대행사 사이트의 구매대행 → 엑셀대량등록에 올리고, 진행 상황에 맞춰 단계를 바꿔 주세요. 올리기 전에 통관품목 번호(L열, 상품명으로 추정한 값)를 확인용 표와 대조해 주세요. 통관품목 번호는 필수라, 비어 있는 줄은 직접 채워야 접수됩니다. 올리면 동백 화면에 내용이 표로 나오고, 거기서 “접수신청”을 눌러야 실제 접수됩니다. 단계를 바꾸면 고객 앱으로 알림이 갑니다.
      </p>

      {/* 할 일 요약 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        {[
          { label: '주문서 미전달', value: notExportedCount, hint: '결제 완료 · 아직 내보내지 않음' },
          { label: '견적 입력 필요', value: quoteNeededCount, hint: '물류센터 입고 · 국제운송비 미입력' },
          { label: '국제운송비 결제 대기', value: quoteWaitingCount, hint: '고객이 결제하면 알림이 옵니다' },
        ].map((card) => (
          <div key={card.label} className="bg-white rounded-[var(--radius-lg)] shadow-card px-4 py-3">
            <p className="text-xs text-text-tertiary">{card.label}</p>
            <p className="text-xl font-bold text-text-primary mt-0.5">{card.value.toLocaleString('ko-KR')}건</p>
            <p className="text-xs text-text-tertiary mt-0.5">{card.hint}</p>
          </div>
        ))}
      </div>

      {pendingReleases.length > 0 && (
        <div className="bg-white rounded-[var(--radius-lg)] shadow-card px-4 py-3 mb-5 text-sm">
          <p className="font-semibold text-text-primary">
            보관 재고 출고 신청 — 견적 대기 {pendingReleases.filter((r) => r.status === 'requested').length}건 · 출고 대기 {pendingReleases.filter((r) => r.status === 'paid').length}건
          </p>
          <ul className="flex flex-wrap gap-2 mt-2">
            {pendingReleases.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setSearchOrderNumber(r.sourcing_orders?.order_number || '')}
                  className="min-h-9 px-3 rounded-full border border-border text-xs text-text-primary hover:border-ink transition-colors"
                >
                  {r.sourcing_orders?.order_number} · {r.release_no}차 · {r.status === 'requested' ? '견적 필요' : '출고 필요'}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-tertiary mt-2">주문번호를 누르면 아래 목록에서 그 주문만 보입니다. 주문 창의 보관 상자에서 처리합니다.</p>
        </div>
      )}

      {/* 필터 영역 */}
      <div className="flex flex-wrap gap-3 mb-4">
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as SourcingOrderStatus | '')}
          aria-label="상태로 걸러 보기"
          className="px-3 py-2 border border-border rounded-[var(--radius-md)] text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white"
        >
          <option value="">전체 상태</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{getSourcingStatusLabel(s)}</option>
          ))}
        </select>
        <input
          type="search"
          value={searchOrderNumber}
          onChange={(e) => setSearchOrderNumber(e.target.value)}
          placeholder="주문번호 검색"
          aria-label="주문번호 검색"
          className="px-3 py-2 border border-border rounded-[var(--radius-md)] text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white"
        />
        <span className="text-sm text-text-tertiary self-center">{filteredOrders.length.toLocaleString('ko-KR')}건</span>
      </div>

      {isLoading ? (
        <p className="text-text-tertiary text-center py-12">불러오는 중…</p>
      ) : loadError ? (
        <div className="text-center py-12" role="alert">
          <p className="text-text-secondary mb-3">주문을 불러오지 못했습니다.</p>
          <Button variant="secondary" onClick={loadOrders}>다시 시도</Button>
        </div>
      ) : !filteredOrders.length ? (
        <p className="text-text-tertiary text-center py-12">
          {searchOrderNumber || filterStatus ? '조건에 맞는 주문이 없습니다.' : '주문이 없습니다.'}
        </p>
      ) : (
        <>
        {/* 모바일: 카드 목록 (표는 가로로 넘쳐 '관리' 버튼이 가려진다) */}
        <ul className="md:hidden space-y-3">
          {filteredOrders.map((order) => {
            const exportable = order.status !== 'pending' && order.status !== 'cancelled';
            const todo = nextAction(order);
            const hasQuote = typeof order.intl_shipping_fee === 'number' && order.intl_shipping_fee > 0;
            return (
              <li key={order.id} className="bg-white rounded-[var(--radius-lg)] shadow-card p-4">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked.has(order.id)}
                    disabled={!exportable}
                    onChange={() => toggleChecked(order.id)}
                    aria-label={`${order.order_number} 주문서에 포함`}
                    className="mt-0.5 w-5 h-5 flex-shrink-0 accent-[var(--color-primary)] disabled:opacity-30"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="text-sm font-medium whitespace-nowrap">{order.order_number}</p>
                      <Badge status={order.status} />
                      {order.stock_hold && <span className="px-1.5 py-0.5 rounded-full bg-surface-soft text-[11px] font-medium text-text-secondary">{order.stock_location === 'kr' ? '국내 보관' : '중국 보관'}</span>}
                      {order.rocket_growth && <span className="px-1.5 py-0.5 rounded-full bg-surface-soft text-[11px] font-medium text-text-secondary">로켓</span>}
                    </div>
                    <p className="text-xs text-text-tertiary truncate mt-1">
                      {order.items[0]?.title}
                      {order.items.length > 1 ? ` 외 ${order.items.length - 1}건` : ''}
                    </p>
                  </div>
                  <Button size="sm" variant="tertiary" className="flex-shrink-0 whitespace-nowrap" onClick={() => openEditModal(order)}>
                    관리
                  </Button>
                </div>
                {(todo || order.customer_notice || order.status === 'purchasing' || order.status === 'shipping') && (
                  <p className="text-xs mt-3 leading-relaxed">
                    {(order.status === 'purchasing' || order.status === 'shipping') && (
                      <span className="text-text-secondary">{krStocked(order) ? '한국 창고 보관 중' : getProgressLabel(order, getSourcingStatusLabel)}</span>
                    )}
                    {todo && <span className="font-medium text-primary-active">{order.status === 'paid' ? '' : ' · '}{todo}</span>}
                    {order.customer_notice && <span className="text-text-tertiary"> · 고객 안내 등록됨</span>}
                  </p>
                )}
                <dl className="mt-3 pt-3 border-t border-border-light grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-text-tertiary">상품 결제</dt>
                    <dd className="text-sm mt-0.5">{formatPrice(order.total_krw + order.service_fee + order.shipping_fee)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-tertiary">국제운송비</dt>
                    <dd className="text-sm mt-0.5">
                      {hasQuote ? (
                        <>
                          {formatPrice(order.intl_shipping_fee!)}{' '}
                          <span className={`text-xs ${order.intl_paid_at ? 'text-success-60' : 'text-primary-active'}`}>
                            {order.intl_paid_at ? '결제 완료' : '결제 대기'}
                          </span>
                        </>
                      ) : (
                        <span className="text-text-tertiary">-</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-tertiary">주문일</dt>
                    <dd className="text-sm mt-0.5">{formatDateShort(order.created_at)}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-text-tertiary">국내 운송장</dt>
                    <dd className="text-sm mt-0.5 break-all">{order.tracking_number || '-'}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>

        <div className="hidden md:block bg-white rounded-[var(--radius-lg)] shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[900px]">
              <thead className="bg-surface-soft">
                <tr>
                  <th className="px-3 py-3 w-10"><span className="sr-only">선택</span></th>
                  <th className="px-3 py-3 text-left font-medium text-text-tertiary whitespace-nowrap">주문번호</th>
                  <th className="px-3 py-3 text-left font-medium text-text-tertiary whitespace-nowrap">진행 단계</th>
                  <th className="px-3 py-3 text-left font-medium text-text-tertiary whitespace-nowrap">상품 결제</th>
                  <th className="px-3 py-3 text-left font-medium text-text-tertiary whitespace-nowrap">국제운송비</th>
                  <th className="px-3 py-3 text-left font-medium text-text-tertiary whitespace-nowrap">주문일</th>
                  <th className="px-3 py-3 text-left font-medium text-text-tertiary whitespace-nowrap">국내 운송장</th>
                  <th className="px-3 py-3 text-right font-medium text-text-tertiary whitespace-nowrap">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {filteredOrders.map((order) => {
                  const exportable = order.status !== 'pending' && order.status !== 'cancelled';
                  const todo = nextAction(order);
                  return (
                    <tr key={order.id} className="hover:bg-surface-soft">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={checked.has(order.id)}
                          disabled={!exportable}
                          onChange={() => toggleChecked(order.id)}
                          aria-label={`${order.order_number} 주문서에 포함`}
                          className="w-4 h-4 accent-[var(--color-primary)] disabled:opacity-30"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium whitespace-nowrap">
                          {order.order_number}
                          {order.stock_hold && <span className="inline-block align-middle ml-1.5 px-1.5 py-0.5 rounded-full bg-surface-soft text-[11px] font-medium text-text-secondary">{order.stock_location === 'kr' ? '국내 보관' : '중국 보관'}</span>}
                          {order.rocket_growth && <span className="inline-block align-middle ml-1.5 px-1.5 py-0.5 rounded-full bg-surface-soft text-[11px] font-medium text-text-secondary">로켓</span>}
                        </p>
                        <p className="text-xs text-text-tertiary truncate max-w-[200px]">
                          {order.items[0]?.title}
                          {order.items.length > 1 ? ` 외 ${order.items.length - 1}건` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge status={order.status} />
                          {(order.status === 'purchasing' || order.status === 'shipping') && (
                            <span className="text-xs text-text-secondary">{krStocked(order) ? '한국 창고 보관 중' : getProgressLabel(order, getSourcingStatusLabel)}</span>
                          )}
                        </div>
                        {todo && <p className="text-xs font-medium text-primary-active mt-1 whitespace-nowrap">{todo}</p>}
                        {order.customer_notice && <p className="text-xs text-text-tertiary mt-1 whitespace-nowrap">고객 안내 등록됨</p>}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">{formatPrice(order.total_krw + order.service_fee + order.shipping_fee)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {typeof order.intl_shipping_fee === 'number' && order.intl_shipping_fee > 0 ? (
                          <>
                            {formatPrice(order.intl_shipping_fee)}
                            <span className={`block text-xs ${order.intl_paid_at ? 'text-success-60' : 'text-primary-active'}`}>
                              {order.intl_paid_at ? '결제 완료' : '결제 대기'}
                            </span>
                          </>
                        ) : (
                          <span className="text-text-tertiary">-</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-text-tertiary whitespace-nowrap">{formatDateShort(order.created_at)}</td>
                      <td className="px-3 py-3 text-text-tertiary whitespace-nowrap">{order.tracking_number || '-'}</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <Button size="sm" variant="tertiary" className="whitespace-nowrap" onClick={() => openEditModal(order)}>
                          관리
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      <Modal
        isOpen={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `주문 ${selectedOrder.order_number}` : '주문 관리'}
        size="lg"
      >
        {selectedOrder && (
          <div className="space-y-5">
            {/* 주문 내용 */}
            <section>
              <h3 className="text-sm font-semibold text-text-primary mb-2">주문 상품</h3>
              <ul className="space-y-3">
                {selectedOrder.items.map((item, i) => (
                  <li key={i} className="text-sm flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <a
                        href={`https://detail.1688.com/offer/${item.product_id}.html`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-start gap-1 font-medium text-text-primary hover:text-primary hover:underline"
                      >
                        <span className="line-clamp-2">{item.title}</span>
                        <ExternalLink className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" aria-label="1688에서 열기" />
                      </a>
                      <p className="text-xs text-text-tertiary">
                        {item.sku_name ? `${item.sku_name} · ` : ''}
                        {item.quantity.toLocaleString('ko-KR')}개 · ¥{item.price_cny}
                        {item.seller_name ? ` · ${item.seller_name}` : ''}
                      </p>
                    </div>
                    <span className="flex-shrink-0 whitespace-nowrap">{formatPrice(item.price_krw * item.quantity)}</span>
                  </li>
                ))}
              </ul>
              {selectedNotices.length > 0 && (
                <ul className="mt-3 p-3 rounded-[var(--radius-md)] bg-warning-5 space-y-1">
                  {selectedNotices.map((n, i) => (
                    <li key={i} className="text-xs text-text-secondary leading-relaxed">
                      <span className="font-semibold text-ink">{n.level === 'blocked' ? '배송 불가 가능' : '확인 필요'}</span>
                      {' · '}
                      {n.title}
                    </li>
                  ))}
                </ul>
              )}
              {selectedOrder.stock_hold && (
                <StockHoldPanel
                  order={selectedOrder}
                  onItemsSaved={(items) => setSelectedOrder((prev) => (prev && prev.id === selectedOrder.id ? { ...prev, items } : prev))}
                />
              )}
              {selectedOrder.rocket_growth && (
                <div className="mt-3 p-3 rounded-[var(--radius-md)] bg-surface-soft">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <p className="text-sm font-semibold text-ink">쿠팡 로켓그로스 입고</p>
                    <Button size="sm" variant="secondary" onClick={() => handleRocketExport(selectedOrder.id)} isLoading={isExporting}>
                      로켓 주문서 내려받기
                    </Button>
                  </div>
                  <ul className="space-y-1 text-xs text-text-secondary">
                    {selectedOrder.items.map((item, i) => (
                      <li key={i} className="break-all">
                        <span className="font-mono text-ink">{item.rocket_barcode || '바코드 없음'}</span>
                        {' · '}
                        {item.rocket_label_name || item.title}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-text-tertiary mt-2 leading-relaxed">
                    동백 사이트의 로켓그로스 → 로켓 엑셀대량등록에 올립니다(구분: 로켓 구매대행, 운송방식은 화면에서 선택). 상호명(영문)과 통관품목 번호를 확인하고, 고객이 1:1 상담으로 보낸 상품 바코드 파일·물류 부착 서류·박스 동봉 서류를 등록 화면에서 첨부해 주세요. 라벨 부착(개당 100원~), 새 상자 포장, 파렛트 등 작업비는 견적에 따로 더합니다.
                  </p>
                </div>
              )}
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div>
                <h3 className="text-sm font-semibold text-text-primary mb-1">배송지</h3>
                {selectedOrder.shipping_address ? (
                  <p className="text-text-secondary leading-relaxed">
                    {selectedOrder.shipping_address.name} · {selectedOrder.shipping_address.phone}
                    <br />
                    {selectedOrder.shipping_address.postal_code ? `(${selectedOrder.shipping_address.postal_code}) ` : ''}
                    {selectedOrder.shipping_address.address} {selectedOrder.shipping_address.detail_address}
                  </p>
                ) : (
                  <p className="text-text-tertiary">배송지 정보가 없습니다.</p>
                )}
                {isWarehouseAddress(selectedOrder.shipping_address) && (
                  <p className="text-xs text-text-secondary leading-relaxed mt-2 p-2 rounded-[var(--radius-sm)] bg-warning-5">{WAREHOUSE_ADDRESS_NOTICE}</p>
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-text-primary mb-1">사업자</h3>
                {selectedOrder.business_info ? (
                  <p className="text-text-secondary leading-relaxed">
                    {selectedOrder.business_info.company_name} ({selectedOrder.business_info.representative})
                    <br />
                    {selectedOrder.business_info.registration_number}
                  </p>
                ) : (
                  <p className="text-text-tertiary">사업자 정보가 없습니다.</p>
                )}
              </div>
            </section>

            {(selectedOrder.packing_reinforce || selectedOrder.insurance_requested || selectedOrder.request_note) && (
              <section className="text-sm p-3 rounded-[var(--radius-md)] bg-surface-soft">
                <h3 className="text-sm font-semibold text-text-primary mb-1">고객 요청</h3>
                {(selectedOrder.packing_reinforce || selectedOrder.insurance_requested) && (
                  <p className="text-text-secondary">
                    {[selectedOrder.packing_reinforce && '포장 보강', selectedOrder.insurance_requested && '운송 보험'].filter(Boolean).join(' · ')}
                    <span className="text-text-tertiary"> — 배송대행 주문서에 신청하고, 비용은 국제운송비 견적에 더해 주세요.</span>
                  </p>
                )}
                {selectedOrder.request_note && <p className="text-text-secondary whitespace-pre-line break-words mt-1">{selectedOrder.request_note}</p>}
              </section>
            )}

            <hr className="border-border-light" />

            {/* 진행 */}
            <div>
              <label htmlFor="order-progress" className="text-sm font-medium text-muted mb-1.5 block">진행 단계</label>
              <select id="order-progress" value={progress} onChange={(e) => setProgress(e.target.value)} className={FIELD_CLASS}>
                {PROGRESS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <p className="text-xs text-text-tertiary mt-1.5 leading-relaxed">
                순서: 1688 주문 → 판매자 발송 → 물류센터 입고·검수 → 국제운송비 견적 → 고객 결제 → 포장·출고 → 국제 운송 → 통관 → 국내 배송.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="배송대행 주문서 번호"
                value={partnerOrderNo}
                onChange={(e) => setPartnerOrderNo(e.target.value)}
                placeholder="배송대행사 주문서 번호"
              />
              <Input
                label="중국 내 트래킹 번호"
                value={cnTracking}
                onChange={(e) => setCnTracking(e.target.value)}
                placeholder="판매자가 보낸 택배 번호"
              />
              <div>
                <label htmlFor="order-method" className="text-sm font-medium text-muted mb-1.5 block">국제 배송 방식</label>
                <select
                  id="order-method"
                  value={shippingMethod}
                  onChange={(e) => setShippingMethod(e.target.value as ShippingMethod)}
                  className={FIELD_CLASS}
                >
                  {(Object.keys(SHIPPING_METHODS) as ShippingMethod[]).map((m) => (
                    <option key={m} value={m}>{SHIPPING_METHODS[m].label} ({SHIPPING_METHODS[m].leadTime})</option>
                  ))}
                </select>
              </div>
              <Input
                label="측정 무게 (kg)"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                inputMode="decimal"
                placeholder="예: 3.5"
              />
            </div>

            {/* 검수 */}
            <div className="grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-4">
              <div>
                <label htmlFor="order-inspection" className="text-sm font-medium text-muted mb-1.5 block">검수 결과</label>
                <select
                  id="order-inspection"
                  value={inspectionResult}
                  onChange={(e) => setInspectionResult(e.target.value as '' | 'ok' | 'issue')}
                  className={FIELD_CLASS}
                >
                  <option value="">검수 전</option>
                  <option value="ok">이상 없음</option>
                  <option value="issue">문제 있음</option>
                </select>
              </div>
              <Input
                label="검수 메모 (고객에게 보임)"
                value={inspectionNote}
                onChange={(e) => setInspectionNote(e.target.value)}
                placeholder="예: 수량 일치, 외부 상자 일부 찌그러짐"
              />
            </div>

            {/* 요율표로 견적 계산 */}
            {!intlLocked && (
              <div className="p-3 rounded-[var(--radius-md)] bg-surface-soft">
                <p className="text-sm font-medium text-muted mb-2">상자 크기 (cm) — 부피 할증 계산용, 저장되지 않습니다</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['width', 'depth', 'height'] as const).map((key) => (
                    <input
                      key={key}
                      value={dims[key]}
                      onChange={(e) => setDims((d) => ({ ...d, [key]: e.target.value.replace(/[^\d.]/g, '') }))}
                      inputMode="decimal"
                      placeholder={{ width: '가로', depth: '세로', height: '높이' }[key]}
                      aria-label={{ width: '가로 cm', depth: '세로 cm', height: '높이 cm' }[key]}
                      className={FIELD_CLASS}
                    />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary leading-relaxed">
                  <p className="min-w-0">
                    {!hasRates
                      ? `${SHIPPING_METHODS[shippingMethod].label} 요율표가 비어 있습니다. 위쪽 "국제운송비 요율표"에 배송대행사 요금을 넣으면 무게로 자동 계산됩니다.`
                      : isLcl
                        ? lclQuote
                          ? `부피 ${lclQuote.cbm}CBM — 운송비 ${formatPrice(lclQuote.freight)} + 중국 내 비용(서류·부두 픽업) ${formatPrice(lclQuote.chinaCosts)} + 사업자통관 수수료 ${formatPrice(lclQuote.customsFee)}${purchaseFee ? ` + 구매 수수료 ${formatPrice(purchaseFee)}` : ''} = ${formatPrice(quoteTotal ?? lclQuote.fee)} · 화·목 출항 단가(부가세 포함) 기준, 국내 화물 운임은 착불`
                          : '상자 크기(여러 상자면 전체 부피에 해당하는 크기)를 넣으면 CBM 기준으로 계산합니다.'
                      : !quote
                        ? '측정 무게를 넣으면 요율표로 금액을 계산합니다.'
                        : quote.fee === null || quote.baseFee === null
                          ? '요율표 범위를 벗어나는 무게입니다. 배송대행사 견적을 직접 입력해 주세요.'
                          : `운송비 ${formatPrice(quote.baseFee)}${quote.weightSurcharge ? ` + 무게 할증 ${formatPrice(quote.weightSurcharge)}` : ''}${quote.sizeSurcharge ? ` + 부피 할증 ${formatPrice(quote.sizeSurcharge)} (세 변 합 ${quote.sideSum}cm)` : ''} + 사업자통관 수수료 ${formatPrice(quote.customsFee)}${remoteShortfall ? ` + 도서산간 차액 ${formatPrice(remoteShortfall)}` : ''}${purchaseFee ? ` + 구매 수수료 ${formatPrice(purchaseFee)}` : ''} = ${formatPrice(quoteTotal ?? quote.fee)}${quote.oversize ? ' · 할증료 표를 벗어나는 크기·무게입니다 (화물 택배 착불 대상인지 확인)' : ''}`}
                  </p>
                  {quoteTotal !== null && (
                    <Button size="sm" variant="secondary" onClick={() => setIntlFee(String(quoteTotal))}>이 금액 넣기</Button>
                  )}
                </div>
                <label htmlFor="include-purchase-fee" className="mt-2 flex items-center gap-2 min-h-11 text-xs text-text-secondary cursor-pointer">
                  <input
                    id="include-purchase-fee"
                    type="checkbox"
                    checked={includePurchaseFee}
                    onChange={(e) => setIncludePurchaseFee(e.target.checked)}
                    className="w-4 h-4"
                  />
                  배송대행사 구매 수수료(상품 금액의 {Math.round(purchaseFeeRate * 1000) / 10}%)를 견적에 포함
                </label>
              </div>
            )}

            {/* 국제운송비 견적 */}
            <div>
              <Input
                label="국제운송 · 통관비 견적 (원)"
                value={intlFee}
                onChange={(e) => setIntlFee(e.target.value)}
                inputMode="numeric"
                placeholder="예: 28000"
                disabled={intlLocked}
                helperText={
                  intlLocked
                    ? `고객이 ${formatDate(selectedOrder.intl_paid_at!)}에 결제했습니다. 금액은 바꿀 수 없습니다.`
                    : '금액을 넣고 진행 단계를 "국제운송비 결제 대기"로 저장하면 고객에게 결제 안내가 갑니다.'
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[12rem_1fr] gap-4">
              <div>
                <label htmlFor="order-carrier" className="text-sm font-medium text-muted mb-1.5 block">국내 택배사</label>
                <select
                  id="order-carrier"
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value as DomesticCarrier)}
                  className={FIELD_CLASS}
                >
                  {(Object.keys(DOMESTIC_CARRIERS) as DomesticCarrier[]).map((c) => (
                    <option key={c} value={c}>{DOMESTIC_CARRIERS[c].label}{DOMESTIC_CARRIERS[c].cod ? ' (착불)' : ''}</option>
                  ))}
                </select>
              </div>
              <Input
                label="국내 운송장 번호"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="배송대행 주문서에 표시된 한국 운송장 번호"
              />
            </div>
            <p className="text-xs text-text-tertiary leading-relaxed -mt-2">{LARGE_CARGO_NOTICE}</p>

            <div>
              <label htmlFor="order-customer-notice" className="text-sm font-medium text-muted mb-1.5 block">
                고객 안내 (고객에게 보이고 알림이 갑니다)
              </label>
              <div className="flex flex-wrap gap-2 mb-2">
                {CUSTOMER_NOTICE_TEMPLATES.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => setCustomerNotice(t.text)}
                    className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-text-secondary hover:border-primary hover:text-primary transition-colors"
                  >
                    {t.label}
                  </button>
                ))}
                {customerNotice && (
                  <button
                    type="button"
                    onClick={() => setCustomerNotice('')}
                    className="px-3 py-1.5 text-xs font-medium rounded-full text-text-tertiary hover:text-text-primary transition-colors"
                  >
                    안내 지우기
                  </button>
                )}
              </div>
              <textarea
                id="order-customer-notice"
                value={customerNotice}
                onChange={(e) => setCustomerNotice(e.target.value)}
                rows={5}
                maxLength={1000}
                placeholder="품절·가격 변동·옵션 변경처럼 고객 확인이 필요한 일을 적어 주세요. 해결되면 지워 주세요."
                className={`${FIELD_CLASS} resize-none`}
              />
            </div>

            <div>
              <label htmlFor="order-note" className="text-sm font-medium text-muted mb-1.5 block">관리자 메모 (내부용)</label>
              <textarea
                id="order-note"
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                rows={3}
                className={`${FIELD_CLASS} resize-none`}
              />
            </div>

            <ul className="text-xs text-text-tertiary leading-relaxed p-3 rounded-[var(--radius-md)] bg-surface-soft space-y-1.5 list-disc pl-7">
              <li>물류센터 보관 기한(지나면 자동 폐기): 미결제·출고 보류 {PARTNER_STORAGE_DAYS.unpaid}일 · 오류 입고 {PARTNER_STORAGE_DAYS.wrongArrival}일 · 재고 등록 {PARTNER_STORAGE_DAYS.stocked}일.</li>
              <li>보관 기한이 지난 화물은 1파렛트(110×110×200cm)당 하루 2,000원(부가세 별도)의 보관료가 붙습니다.</li>
              <li>통관 추가 비용(발생 시 견적에 반영): 원산지증명서 28,000원 · 목록배제 5,000원 · 적하정정 12,000원 · 카톤 분할 5,500원 · 폐기 5,500원 · 국내 회수·재발송 6,000원(CJ) · 신고 내용이 실제와 다르면 과태료 8만~10만 원. 검역 수수료·보세창고료는 실비.</li>
              <li>사업자 통관은 수취인에 상호가 적혀야 하고 모든 물품에 원산지 표시가 있어야 합니다. 주문서에는 상호가 수취인으로 들어갑니다.</li>
              <li>도서산간 추가 운임은 지역별로 3,000~8,000원입니다(제주 3,000원, 우도 6,000원, 추자·신안 7,000원 등, 착불 불가). 주문 때 받은 3,000원보다 많은 지역은 차액이 견적 계산에 자동으로 더해집니다(지번 주소 기준, 도로명 주소는 놓칠 수 있음).</li>
              <li>국내 운송장은 대형·여러 상자일 때 출고 뒤 한 번 바뀔 수 있습니다. 번호를 고쳐 저장하면 고객에게 알림이 갑니다.</li>
              <li>파손·분실 보상: 배송대행사는 유료 보험에 든 건, 또는 포장 보강 같은 부가 서비스를 쓰고도 파손·분실된 건만 운송사에 보상을 청구해 줍니다(파손면책 품목 제외). 깨지기 쉬운 상품은 주문서 요청사항에 보험·포장 보강을 적어 주세요.</li>
              <li>배송대행사 출고 기준: 한국 시각 09:30 전에 배송대행사 결제가 끝나면 당일 오전, 그 뒤면 다음 날 오전 출고. 출고된 뒤에는 보류할 수 없습니다.</li>
            </ul>

            <div className="flex gap-3 justify-end">
              <Button variant="tertiary" onClick={() => setSelectedOrder(null)}>닫기</Button>
              <Button onClick={handleUpdate} isLoading={isUpdating}>저장</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal isOpen={ratesOpen} onClose={() => setRatesOpen(false)} title="국제운송비 요율표" size="lg">
        <div className="space-y-4">
          <p className="text-sm text-text-secondary leading-relaxed">
            배송대행사 요금표를 한 줄에 하나씩 “무게(kg), 금액(원)” 으로 옮겨 적어 주세요. 각 줄은 “이 무게까지 얼마”라는 뜻입니다.
            여기에 통관비 등 고객에게 함께 청구할 금액을 더해 적어도 됩니다. 고객에게는 표가 보이지 않고, 주문별 견적 금액만 보입니다.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(['sea', 'air'] as const).map((method) => (
              <div key={method}>
                <label htmlFor={`rates-${method}`} className="text-sm font-medium text-muted mb-1.5 block">
                  {SHIPPING_METHODS[method].label}
                </label>
                <textarea
                  id={`rates-${method}`}
                  value={rateText[method]}
                  onChange={(e) => setRateText((t) => ({ ...t, [method]: e.target.value }))}
                  rows={10}
                  placeholder={'0.5, 6500\n1, 7500\n2, 9500'}
                  className={`${FIELD_CLASS} resize-y font-mono`}
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-text-tertiary leading-relaxed">
            동백인터내셔널 배송비용안내의 부가세 포함 금액입니다 (100kg까지). 무게 할증(해운 4kg 초과, 항공 2kg 이상)과 부피 할증(세 변의 합 80cm 초과), 사업자통관 수수료 22,000원은 견적 계산 때 자동으로 더합니다. 도서산간 차액도 자동으로 더하고, 구매 수수료는 계산기의 체크 상자로 넣을 수 있습니다. 부가 서비스와 관·부가세는 들어 있지 않으니 견적에 따로 더해 주세요.
          </p>
          <div className="flex gap-3 justify-end">
            <Button variant="tertiary" onClick={() => setRatesOpen(false)}>닫기</Button>
            <Button onClick={saveRates} isLoading={savingRates}>저장</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
