'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { ArrowLeft, Building2, CreditCard, MapPin, Search, ShieldCheck, Wallet } from 'lucide-react';
import { clearBuyNow, clearCart, getBuyNowItems, getCart } from '@/lib/cart';
import { formatPrice } from '@/lib/utils';
import { createClient } from '@/lib/supabase';
import {
  DOMESTIC_SHIPPING_FEE,
  getDomesticShippingFee,
  getRemoteAreaSurcharge,
} from '@/lib/shipping';
import { openPostcodeSearch } from '@/lib/daum-postcode';
import { payForOrder, getOrderAmount, getOrderName, type PayableOrder } from '@/lib/checkout-payment';
import Button from '@/components/ui/Button';
import { ORDERS_PAUSED, ORDERS_PAUSED_MESSAGE, ORDERS_PAUSED_TITLE } from '@/lib/ordering';
import { STOCK_LOCATIONS, type StockLocation } from '@/lib/stock-release';
import { LARGE_CARGO_NOTICE, SHIPPING_METHODS, VOLUME_SURCHARGE_FREE, WAREHOUSE_ADDRESS_NOTICE, isWarehouseAddress, PARTNER_STORAGE_DAYS, type ShippingMethod } from '@/lib/fulfillment';
import { getImportNotices } from '@/lib/sourcing/import-rules';
import type { SourcingCartItem, BusinessInfo } from '@/types';

interface SavedAddress {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  address: string;
  address_detail: string | null;
  postal_code: string | null;
  is_default: boolean;
}

type CheckoutSource = 'cart' | 'buy-now';

const EMPTY_MANUAL_ADDRESS = {
  label: '기본 배송지',
  name: '',
  phone: '',
  postal_code: '',
  address: '',
  detail_address: '',
};

const EMPTY_BUSINESS: BusinessInfo = {
  company_name: '',
  registration_number: '',
  representative: '',
  business_type: '',
  business_item: '',
  address: '',
};

export default function CheckoutPage() {
  const router = useRouter();
  const [items, setItems] = useState<SourcingCartItem[]>([]);
  const [checkoutSource, setCheckoutSource] = useState<CheckoutSource>('cart');
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('manual');
  const [manual, setManual] = useState(EMPTY_MANUAL_ADDRESS);
  const [saveManualAddress, setSaveManualAddress] = useState(true);
  const [addressLoadError, setAddressLoadError] = useState('');
  const [business, setBusiness] = useState<BusinessInfo>(EMPTY_BUSINESS);
  const [agree, setAgree] = useState({ terms: false, privacy: false, coupang: false });
  const [payMethod, setPayMethod] = useState<'CARD' | 'EASY_PAY'>('CARD');
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>('sea');
  const [packingReinforce, setPackingReinforce] = useState(false);
  const [insuranceRequested, setInsuranceRequested] = useState(false);
  const [requestNote, setRequestNote] = useState('');
  // 쿠팡 로켓그로스 입고 대행: 상품별 쿠팡 바코드와 라벨 상품명 (키 = product_id:sku_id)
  const [rocketGrowth, setRocketGrowth] = useState(false);
  // 물류센터 보관 후 나눠 받기 (로켓그로스 입고와 함께 쓸 수 없다)
  const [stockHold, setStockHold] = useState(false);
  const [stockLocation, setStockLocation] = useState<StockLocation>('cn');
  // 한국 창고 보관료·출고비 안내 (관리자가 적어 둔 문구가 있으면 그것을 보여 준다)
  const [krStorageNotice, setKrStorageNotice] = useState('');
  useEffect(() => {
    if (!stockHold || stockLocation !== 'kr' || krStorageNotice) return;
    fetch('/api/sourcing/storage-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.kr_storage_notice) setKrStorageNotice(data.kr_storage_notice);
      })
      .catch(() => {});
  }, [stockHold, stockLocation, krStorageNotice]);
  const [rocketInfo, setRocketInfo] = useState<Record<string, { barcode: string; label: string }>>({});
  const [submitting, setSubmitting] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  // 결제 실패 후 재시도 시 중복 주문 생성을 막기 위해 생성된 주문을 기억
  // 이 체크아웃 화면에서의 주문 생성 요청을 1건으로 묶는 키 (더블클릭·동시 요청 방지)
  const idempotencyKey = useRef<string>(crypto.randomUUID());
  // fingerprint: 주문을 만들 때의 입력값. 결제 실패 후 배송지·사업자 정보를 고치면 이전 주문을 재사용하지 않는다.
  const [pendingOrder, setPendingOrder] = useState<(PayableOrder & { id: string; fingerprint: string }) | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    const checkoutMode = new URLSearchParams(window.location.search).get('mode');
    const buyNowItems = checkoutMode === 'buy-now' ? getBuyNowItems() : [];
    if (buyNowItems.length > 0) {
      setItems(buyNowItems);
      setCheckoutSource('buy-now');
    } else {
      setItems(getCart());
      setCheckoutSource('cart');
    }

    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) {
        router.replace(`/login?redirect=${encodeURIComponent(`/checkout${window.location.search}`)}`);
        return;
      }
      setUserEmail(data.user.email || '');

      const metadataName =
        data.user.user_metadata?.full_name ||
        data.user.user_metadata?.name ||
        '';

      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('name, phone, business_info')
          .eq('id', data.user.id)
          .single();

        setManual((prev) => ({
          ...prev,
          name: prev.name || profile?.name || metadataName,
          phone: prev.phone || profile?.phone || '',
        }));

        const saved = profile?.business_info as Partial<BusinessInfo> | null;
        if (saved && saved.company_name) {
          setBusiness({ ...EMPTY_BUSINESS, ...saved });
        }
      } catch {
        if (metadataName) {
          setManual((prev) => ({ ...prev, name: prev.name || metadataName }));
        }
      }

      try {
        const res = await fetch('/api/addresses');
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          throw new Error(err?.error || '배송지를 불러오지 못했습니다.');
        }
        const list: SavedAddress[] = await res.json();
        if (Array.isArray(list) && list.length) {
          setAddresses(list);
          setSaveManualAddress(false);
          const def = list.find((a) => a.is_default) || list[0];
          setSelectedAddressId(def.id);
        } else {
          setSaveManualAddress(true);
        }
      } catch (error) {
        setAddressLoadError(error instanceof Error ? error.message : '배송지를 불러오지 못했습니다.');
      } finally {
        setLoaded(true);
      }
    });
  }, [router]);

  // 모바일 하단 고정 결제 바 위로 채팅 버튼이 올라가도록 높이를 알린다 (SupportChatWidget 이 참조)
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(max-width: 1023px)');
    const apply = () => root.style.setProperty('--mobile-action-bar-height', mq.matches ? '4.5rem' : '0px');
    apply();
    mq.addEventListener('change', apply);
    return () => {
      mq.removeEventListener('change', apply);
      root.style.removeProperty('--mobile-action-bar-height');
    };
  }, []);

  const subtotal = items.reduce((s, i) => s + i.price_krw * i.quantity, 0);
  // 주문 상품 전체에 해당하는 수입 주의 안내 (같은 안내는 한 번만)
  const importNotices = useMemo(() => {
    const seen = new Map<string, ReturnType<typeof getImportNotices>[number]>();
    for (const item of items) {
      for (const notice of getImportNotices({ title: item.title })) seen.set(notice.id, notice);
    }
    return [...seen.values()].sort((a, b) => (a.level === b.level ? 0 : a.level === 'blocked' ? -1 : 1));
  }, [items]);

  const shippingAddress = useMemo(() => {
    const sel = addresses.find((a) => a.id === selectedAddressId);
    if (sel) {
      return {
        name: sel.recipient.trim(),
        phone: sel.phone.trim(),
        address: sel.address.trim(),
        detail_address: (sel.address_detail || '').trim(),
        postal_code: (sel.postal_code || '').trim(),
      };
    }
    return {
      name: manual.name.trim(),
      phone: manual.phone.trim(),
      address: manual.address.trim(),
      detail_address: manual.detail_address.trim(),
      postal_code: manual.postal_code.trim(),
    };
  }, [addresses, selectedAddressId, manual]);

  const warehouseAddress = isWarehouseAddress(shippingAddress);
  const remoteSurcharge = getRemoteAreaSurcharge(shippingAddress);
  const shippingFee = getDomesticShippingFee(shippingAddress);
  const total = subtotal + shippingFee;

  const setBiz = (key: keyof BusinessInfo, value: string) =>
    setBusiness((prev) => ({ ...prev, [key]: value }));

  const setManualField = (key: keyof typeof EMPTY_MANUAL_ADDRESS, value: string) =>
    setManual((prev) => ({ ...prev, [key]: value }));

  const handleAddressSearch = async () => {
    try {
      await openPostcodeSearch(({ zonecode, address }) => {
        setManual((m) => ({ ...m, postal_code: zonecode, address }));
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '주소 검색을 열 수 없습니다.');
    }
  };

  const handleBizAddressSearch = async () => {
    try {
      await openPostcodeSearch(({ address }) => {
        setBiz('address', address);
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '주소 검색을 열 수 없습니다.');
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (items.length === 0) {
      toast.error('주문할 상품이 없습니다.');
      return;
    }

    const selectedAddress = addresses.find((address) => address.id === selectedAddressId);
    const formData = new FormData(event.currentTarget);
    const formValue = (name: string, fallback: string) => {
      const value = formData.get(name);
      return (typeof value === 'string' ? value : fallback).trim();
    };
    // 브라우저 자동완성은 화면 값만 채우고 React 상태 변경 이벤트를 누락할 수 있어
    // 직접 입력 배송지는 제출 시점의 실제 폼 값으로 확정한다.
    const submittedShippingAddress = selectedAddress
      ? {
          name: selectedAddress.recipient.trim(),
          phone: selectedAddress.phone.trim(),
          address: selectedAddress.address.trim(),
          detail_address: (selectedAddress.address_detail || '').trim(),
          postal_code: (selectedAddress.postal_code || '').trim(),
        }
      : {
          name: formValue('shipping_name', manual.name),
          phone: formValue('shipping_phone', manual.phone),
          address: formValue('shipping_address', manual.address),
          detail_address: formValue('shipping_address_detail', manual.detail_address),
          postal_code: formValue('shipping_postal_code', manual.postal_code),
        };

    const missingShippingField = [
      { value: submittedShippingAddress.name, name: 'shipping_name', label: '받는 분' },
      { value: submittedShippingAddress.phone, name: 'shipping_phone', label: '연락처' },
      { value: submittedShippingAddress.address, name: 'shipping_address', label: '주소' },
    ].find((field) => !field.value);
    const form = event.currentTarget;
    // 어느 칸이 문제인지 표시하고 그 칸으로 이동시킨다
    const failField = (name: string, message: string) => {
      setFieldError(name);
      toast.error(message);
      const field = form.elements.namedItem(name);
      if (field instanceof HTMLElement) {
        field.scrollIntoView({ behavior: 'smooth', block: 'center' });
        field.focus({ preventScroll: true });
      }
    };
    if (missingShippingField) {
      if (selectedAddress) {
        toast.error(`선택한 배송지에 ${missingShippingField.label} 정보가 없습니다. 새 배송지를 입력해주세요.`);
      } else {
        failField(missingShippingField.name, `배송지의 ${missingShippingField.label} 항목을 입력해주세요.`);
      }
      return;
    }
    const regDigits = business.registration_number.replace(/\D/g, '');
    const missingBusinessField = [
      { ok: !!business.company_name.trim(), name: 'biz_company_name', label: '상호' },
      { ok: regDigits.length === 10, name: 'biz_registration_number', label: '사업자등록번호(숫자 10자리)' },
      { ok: !!business.representative.trim(), name: 'biz_representative', label: '대표자명' },
      { ok: !!business.business_type.trim(), name: 'biz_business_type', label: '업태' },
      { ok: !!business.business_item.trim(), name: 'biz_business_item', label: '종목' },
      { ok: !!business.address.trim(), name: 'biz_address', label: '사업장 주소' },
    ].find((field) => !field.ok);
    if (missingBusinessField) {
      failField(missingBusinessField.name, `사업자 정보의 ${missingBusinessField.label} 항목을 확인해주세요.`);
      return;
    }
    if (rocketGrowth) {
      const index = items.findIndex((i) => !/^[A-Za-z0-9-]{6,40}$/.test((rocketInfo[`${i.product_id}:${i.sku_id || ''}`]?.barcode || '').replace(/\s+/g, '')));
      if (index >= 0) {
        failField(`rocket_barcode_${index}`, '로켓그로스 입고 상품의 쿠팡 바코드 번호를 입력해주세요.');
        return;
      }
    }
    if (!agree.terms || !agree.privacy || !agree.coupang) {
      failField(!agree.terms ? 'agree_terms' : !agree.privacy ? 'agree_privacy' : 'agree_coupang', '필수 약관에 모두 동의해주세요.');
      return;
    }
    setFieldError(null);

    setSubmitting(true);
    try {
      // 1) 주문 생성 (결제 실패 후 재시도면 기존 pending 주문 재사용 — 단, 입력값을 고쳤으면 새로 만든다)
      const fingerprint = JSON.stringify([items, submittedShippingAddress, business, shippingMethod, packingReinforce, insuranceRequested, requestNote, rocketGrowth, rocketGrowth ? rocketInfo : null, stockHold, stockLocation]);
      let order = pendingOrder;
      if (order && order.fingerprint !== fingerprint) {
        // 이전 주문은 결제되지 않은 채 남으므로 취소해 둔다 (실패해도 새 주문 진행에는 영향 없음)
        await fetch(`/api/sourcing/orders/${order.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'cancelled' }),
        }).catch(() => {});
        idempotencyKey.current = crypto.randomUUID();
        setPendingOrder(null);
        order = null;
      }
      if (!order) {
        const res = await fetch('/api/sourcing/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map((i) => ({
              product_id: i.product_id,
              title: i.title,
              image: i.image,
              sku_id: i.sku_id,
              sku_name: i.sku_name,
              quantity: i.quantity,
              price_cny: i.price_cny,
              price_krw: i.price_krw,
              ...(rocketGrowth
                ? {
                    rocket_barcode: (rocketInfo[`${i.product_id}:${i.sku_id || ''}`]?.barcode || '').replace(/\s+/g, ''),
                    rocket_label_name: rocketInfo[`${i.product_id}:${i.sku_id || ''}`]?.label || '',
                  }
                : {}),
            })),
            idempotency_key: idempotencyKey.current,
            shipping_method: shippingMethod,
            packing_reinforce: packingReinforce,
            insurance_requested: insuranceRequested,
            request_note: requestNote,
            rocket_growth: rocketGrowth,
            stock_hold: stockHold && !rocketGrowth,
            stock_location: stockLocation,
            shipping_address: submittedShippingAddress,
            save_shipping_address:
              !selectedAddress && saveManualAddress,
            shipping_address_label:
              formValue('shipping_label', manual.label) ||
              (addresses.length ? '새 배송지' : '기본 배송지'),
            business_info: business,
            terms_agreed: agree,
          }),
        });

        if (res.status === 401) {
          router.replace(`/login?redirect=${encodeURIComponent(`/checkout${window.location.search}`)}`);
          return;
        }
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: '주문 생성에 실패했습니다.' }));
          toast.error(err.error || '주문 생성에 실패했습니다.');
          return;
        }

        const created = await res.json();
        order = {
          id: created.id as string,
          order_number: created.order_number as string,
          // 결제 금액은 서버가 확정한 값 기준 (배송비 서버 재계산 반영)
          amount: getOrderAmount(created),
          orderName: getOrderName(items),
          fingerprint,
        };
        setPendingOrder(order);
      }

      // 2) 포트원 결제 + 서버 승인 확인 (모바일은 redirectUrl로 이동 후 success 페이지에서 승인 확인)
      const result = await payForOrder(order, {
        payMethod,
        source: checkoutSource,
        customer: {
          fullName: submittedShippingAddress.name,
          phoneNumber: submittedShippingAddress.phone,
          email: userEmail,
        },
      });

      if (result.status === 'not-paid') {
        // 주문은 결제 대기로 유지 — 이 화면에서 바로, 또는 주문 내역에서 다시 결제할 수 있다
        toast.error(result.message);
        return;
      }
      if (result.status === 'unconfirmed') {
        router.push(`/checkout/fail?order=${encodeURIComponent(order.order_number)}&message=${encodeURIComponent(result.message)}`);
        return;
      }

      if (checkoutSource === 'buy-now') {
        clearBuyNow();
      } else {
        clearCart();
      }
      router.push(`/checkout/success?orderId=${order.order_number}&confirmed=1`);
    } catch (e) {
      console.error('[checkout] payment error:', e);
      toast.error('결제 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  if (ORDERS_PAUSED) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <ShieldCheck className="w-12 h-12 text-muted-soft mx-auto mb-4" />
        <h1 className="text-lg font-semibold text-ink mb-2">{ORDERS_PAUSED_TITLE}</h1>
        <p className="text-sm text-body leading-relaxed mb-6">{ORDERS_PAUSED_MESSAGE}</p>
        <Link href="/shop" className="text-primary hover:underline text-sm">상품 둘러보기</Link>
      </div>
    );
  }

  if (loaded && items.length === 0) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <ShieldCheck className="w-12 h-12 text-muted-soft mx-auto mb-4" />
        <h1 className="text-lg font-semibold text-ink mb-2">주문할 상품이 없습니다</h1>
        <Link href="/shop" className="text-primary hover:underline text-sm">소싱하러 가기</Link>
      </div>
    );
  }

  // 16px 미만이면 iOS가 입력 시 화면을 확대하므로 text-base
  const inputCls = 'w-full px-3 py-2.5 border border-hairline rounded-[var(--radius-sm)] text-base bg-canvas focus:outline-none focus:border-ink aria-[invalid=true]:border-error';
  const labelCls = 'block text-xs font-medium text-body mb-1';
  const invalid = (name: string) => (fieldError === name ? true : undefined);
  const totalQuantity = items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28 lg:pb-8">
      <div className="flex items-center gap-1 mb-4 sm:mb-6">
        <button
          type="button"
          aria-label="이전 화면으로"
          onClick={() => (window.history.length > 1 ? router.back() : router.push(checkoutSource === 'buy-now' ? '/shop' : '/cart'))}
          className="w-11 h-11 -ml-3 flex items-center justify-center text-muted hover:text-ink transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold text-ink">주문/결제</h1>
      </div>

      <form id="checkout-form" onSubmit={handleSubmit} noValidate className="lg:grid lg:grid-cols-3 lg:gap-8">
        <div className="lg:col-span-2 space-y-6 mb-6 lg:mb-0">
          {/* 주문 상품 — 결제 전에 무엇을 몇 개 사는지 확인 */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="text-sm font-semibold mb-3">
              주문 상품 <span className="font-normal text-muted">{items.length}종 · {totalQuantity.toLocaleString('ko-KR')}개</span>
            </h2>
            <ul className="divide-y divide-hairline">
              {items.map((item) => (
                <li key={item.product_id + (item.sku_id || '')} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="w-12 h-12 flex-shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-surface-soft">
                    {item.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/image-proxy?url=${encodeURIComponent(item.image)}`}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink line-clamp-2">{item.title}</p>
                    <p className="text-xs text-muted">
                      {item.sku_name ? `${item.sku_name} · ` : ''}{formatPrice(item.price_krw)} × {item.quantity.toLocaleString('ko-KR')}개
                    </p>
                  </div>
                  <p className="text-sm font-medium text-ink whitespace-nowrap">{formatPrice(item.price_krw * item.quantity)}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* 배송지 */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold mb-4">
              <MapPin className="w-4 h-4 text-primary" /> 배송지
            </h2>
            {addressLoadError && (
              <div className="mb-4 rounded-[var(--radius-sm)] border border-warning/30 bg-warning-5 px-3 py-2 text-xs text-warning">
                저장된 배송지를 불러오지 못했습니다. 새 배송지를 입력하면 주문은 계속 진행됩니다.
              </div>
            )}
            {addresses.length > 0 && (
              <div className="space-y-2 mb-4">
                {addresses.map((a) => (
                  <label key={a.id} className="flex items-start gap-2.5 p-3 border border-hairline rounded-[var(--radius-sm)] cursor-pointer hover:border-ink transition-colors">
                    <input
                      type="radio"
                      name="addr"
                      checked={selectedAddressId === a.id}
                      onChange={() => setSelectedAddressId(a.id)}
                      className="mt-1 accent-[var(--color-primary)]"
                    />
                    <div className="text-sm">
                      <p className="font-medium text-ink">
                        {a.label} · {a.recipient}
                        {a.is_default && <span className="ml-2 text-[11px] text-primary">기본</span>}
                      </p>
                      <p className="text-muted text-xs mt-0.5">{a.phone}</p>
                      <p className="text-muted text-xs">
                        {a.postal_code ? `(${a.postal_code}) ` : ''}{a.address} {a.address_detail || ''}
                      </p>
                    </div>
                  </label>
                ))}
                <label className="flex items-center gap-2.5 p-3 border border-hairline rounded-[var(--radius-sm)] cursor-pointer hover:border-ink transition-colors">
                  <input
                    type="radio"
                    name="addr"
                    checked={!addresses.some((a) => a.id === selectedAddressId)}
                    onChange={() => setSelectedAddressId('manual')}
                    className="accent-[var(--color-primary)]"
                  />
                  <span className="text-sm text-ink">새 배송지 직접 입력</span>
                </label>
              </div>
            )}

            {!addresses.some((a) => a.id === selectedAddressId) && (
              <div className="grid sm:grid-cols-2 gap-3">
                {saveManualAddress && (
                  <input
                    className={inputCls}
                    name="shipping_label"
                    aria-label="배송지 이름"
                    aria-invalid={invalid('shipping_label')}
                    autoComplete="off"
                    placeholder="배송지 이름 (예: 회사)"
                    value={manual.label}
                    onChange={(e) => setManualField('label', e.target.value)}
                  />
                )}
                {saveManualAddress && <div className="hidden sm:block" />}
                <input
                  className={inputCls}
                  name="shipping_name"
                    aria-label="받는 분"
                    aria-invalid={invalid('shipping_name')}
                  autoComplete="shipping name"
                  placeholder="받는 분"
                  value={manual.name}
                  onChange={(e) => setManualField('name', e.target.value)}
                />
                <input
                  className={inputCls}
                  name="shipping_phone"
                    aria-label="연락처"
                    aria-invalid={invalid('shipping_phone')}
                  type="tel"
                  inputMode="tel"
                  autoComplete="shipping tel"
                  placeholder="연락처 (010-0000-0000)"
                  value={manual.phone}
                  onChange={(e) => setManualField('phone', e.target.value)}
                />
                <div className="sm:col-span-2 flex gap-2">
                  <input
                    className={`${inputCls} max-w-[150px] bg-surface-soft cursor-pointer`}
                    name="shipping_postal_code"
                    aria-label="우편번호"
                    aria-invalid={invalid('shipping_postal_code')}
                    autoComplete="shipping postal-code"
                    placeholder="우편번호"
                    value={manual.postal_code}
                    readOnly
                    onClick={handleAddressSearch}
                  />
                  <button
                    type="button"
                    onClick={handleAddressSearch}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-[var(--radius-sm)] border border-ink text-sm font-medium text-ink hover:bg-surface-soft transition-colors whitespace-nowrap"
                  >
                    <Search className="w-4 h-4" />
                    주소 찾기
                  </button>
                </div>
                <input
                  className={`${inputCls} sm:col-span-2 bg-surface-soft cursor-pointer`}
                  name="shipping_address"
                    aria-label="주소"
                    aria-invalid={invalid('shipping_address')}
                  autoComplete="shipping address-line1"
                  placeholder="주소 (주소 찾기로 입력)"
                  value={manual.address}
                  readOnly
                  onClick={handleAddressSearch}
                />
                <input
                  className={`${inputCls} sm:col-span-2`}
                  name="shipping_address_detail"
                    aria-label="상세 주소"
                    aria-invalid={invalid('shipping_address_detail')}
                  autoComplete="shipping address-line2"
                  placeholder="상세 주소 입력 (동/호수 등)"
                  value={manual.detail_address}
                  onChange={(e) => setManualField('detail_address', e.target.value)}
                />
                <label className="sm:col-span-2 flex items-center gap-2.5 text-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveManualAddress}
                    onChange={(e) => setSaveManualAddress(e.target.checked)}
                    className="accent-[var(--color-primary)]"
                  />
                  <span>이 배송지를 기본 배송지로 저장</span>
                </label>
              </div>
            )}
          </section>

          {/* 물류센터 주소 안내 — 배송지 바로 아래에 둔다 */}
          {warehouseAddress && (
            <section className="bg-warning-5 border border-warning/30 rounded-[var(--radius-md)] p-5" role="status">
              <h2 className="text-sm font-semibold mb-1">배송지를 확인해 주세요</h2>
              <p className="text-xs text-body leading-relaxed">{WAREHOUSE_ADDRESS_NOTICE}</p>
            </section>
          )}

          {/* 국제 배송 방식 */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="text-sm font-semibold mb-1">국제 배송 방식</h2>
            <p className="text-xs text-body mb-3 leading-relaxed">
              중국 물류센터에서 한국까지 오는 방법입니다. 운송비는 입고 후 무게·부피를 확인해 견적으로 안내드립니다.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="국제 배송 방식">
              {(Object.keys(SHIPPING_METHODS) as ShippingMethod[]).map((method) => {
                const info = SHIPPING_METHODS[method];
                const selected = shippingMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setShippingMethod(method)}
                    className={`text-left min-h-11 p-3 border rounded-[var(--radius-sm)] transition-colors ${
                      selected ? 'border-ink bg-surface-soft' : 'border-hairline hover:border-ink'
                    }`}
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="text-sm font-semibold text-ink">{info.label}</span>
                      <span className="text-xs text-body">{info.leadTime}</span>
                    </span>
                    <span className="block text-xs text-body mt-1 leading-relaxed">{info.note}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-body mt-3 leading-relaxed">{VOLUME_SURCHARGE_FREE} {LARGE_CARGO_NOTICE}</p>
          </section>

          {/* 부가 서비스 · 요청사항 */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="text-sm font-semibold mb-1">포장 · 보험 <span className="font-normal text-muted">(선택)</span></h2>
            <p className="text-xs text-body mb-3 leading-relaxed">
              물류센터에서 하는 부가 서비스입니다. 비용은 국제운송비 견적에 함께 안내되며, 결제 전에 금액을 확인하실 수 있습니다.
            </p>
            <div className="space-y-2">
              {[
                {
                  id: 'opt-packing',
                  checked: packingReinforce,
                  set: setPackingReinforce,
                  label: '포장 보강',
                  note: '깨지기 쉽거나 찌그러지기 쉬운 상품에 완충재와 보강 포장을 더합니다.',
                },
                {
                  id: 'opt-insurance',
                  checked: insuranceRequested,
                  set: setInsuranceRequested,
                  label: '운송 보험',
                  note: '국제 운송 중 파손·분실에 대비한 유료 보험입니다. 파손면책 품목은 가입할 수 없습니다.',
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  htmlFor={opt.id}
                  className={`flex items-start gap-3 min-h-11 p-3 border rounded-[var(--radius-sm)] cursor-pointer transition-colors ${
                    opt.checked ? 'border-ink bg-surface-soft' : 'border-hairline hover:border-ink'
                  }`}
                >
                  <input
                    id={opt.id}
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="mt-0.5 w-4 h-4 flex-shrink-0 accent-[var(--color-primary)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{opt.label}</span>
                    <span className="block text-xs text-body mt-0.5 leading-relaxed">{opt.note}</span>
                  </span>
                </label>
              ))}
            </div>
            <label htmlFor="request-note" className="text-sm font-medium text-muted mt-4 mb-1.5 block">물류센터 요청사항</label>
            <textarea
              id="request-note"
              value={requestNote}
              onChange={(e) => setRequestNote(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="예: 다른 주문과 한 상자로 묶어 주세요 / 원래 상자는 버려도 됩니다"
              className="w-full px-3.5 py-3 border border-hairline rounded-[var(--radius-sm)] text-base text-ink bg-canvas placeholder:text-muted-soft focus:outline-none focus:border-ink resize-none"
            />
            <div className="flex flex-wrap gap-2 mt-2">
              {['다른 주문과 합배송해 주세요', '원래 상자는 제거해 주세요'].map((text) => (
                <button
                  key={text}
                  type="button"
                  disabled={requestNote.includes(text)}
                  onClick={() => setRequestNote((note) => [note.trim(), text].filter(Boolean).join(' / ').slice(0, 500))}
                  className="min-h-11 px-3 text-xs text-body border border-hairline rounded-full hover:border-ink disabled:opacity-40 transition-colors"
                >
                  + {text}
                </button>
              ))}
            </div>
          </section>

          {importNotices.length > 0 && (
            <section className="bg-warning-5 border border-warning/30 rounded-[var(--radius-md)] p-5" aria-label="수입 주의 안내">
              <h2 className="text-sm font-semibold mb-2">주문 전에 확인해 주세요</h2>
              <ul className="space-y-2">
                {importNotices.map((n) => (
                  <li key={n.id} className="text-xs text-body leading-relaxed">
                    <span className="font-semibold text-ink">{n.title}</span> — {n.body}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-body mt-2 leading-relaxed">
                상품명을 기준으로 한 자동 안내입니다. 배송할 수 없는 상품으로 확인되면 담당자가 알려 드리고 해당 금액을 환불합니다.
              </p>
            </section>
          )}

          {/* 물류센터 보관 후 나눠 받기 */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="text-sm font-semibold mb-1">창고 보관 · 나눠 받기 <span className="font-normal text-muted">(선택)</span></h2>
            <p className="text-xs text-body mb-3 leading-relaxed">
              한 번에 많이 주문해 두고, 창고에 보관하면서 필요한 수량만큼 여러 번에 나눠 받을 수 있습니다.
            </p>
            <label
              htmlFor="opt-stock-hold"
              className={`flex items-start gap-3 min-h-11 p-3 border rounded-[var(--radius-sm)] cursor-pointer transition-colors ${
                stockHold ? 'border-ink bg-surface-soft' : 'border-hairline hover:border-ink'
              }`}
            >
              <input
                id="opt-stock-hold"
                type="checkbox"
                checked={stockHold}
                onChange={(e) => {
                  setStockHold(e.target.checked);
                  if (e.target.checked) setRocketGrowth(false);
                }}
                className="w-5 h-5 mt-0.5 flex-shrink-0 accent-[var(--color-primary)]"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">보관해 두고 나눠 받기</span>
                <span className="block text-xs text-body mt-0.5 leading-relaxed">입고·검수가 끝나면 주문 상세에서 받을 수량과 배송지를 정해 출고를 신청합니다.</span>
              </span>
            </label>
            {stockHold && (
              <>
                <fieldset className="mt-3">
                  <legend className="text-xs font-medium text-muted mb-2">보관 장소</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(['cn', 'kr'] as const).map((value) => (
                      <label
                        key={value}
                        htmlFor={`opt-stock-${value}`}
                        className={`flex items-start gap-2.5 min-h-11 p-3 border rounded-[var(--radius-sm)] cursor-pointer transition-colors ${
                          stockLocation === value ? 'border-ink bg-surface-soft' : 'border-hairline hover:border-ink'
                        }`}
                      >
                        <input
                          id={`opt-stock-${value}`}
                          type="radio"
                          name="stock_location"
                          checked={stockLocation === value}
                          onChange={() => setStockLocation(value)}
                          className="w-5 h-5 mt-0.5 flex-shrink-0 accent-[var(--color-primary)]"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink">{STOCK_LOCATIONS[value].label}</span>
                          <span className="block text-xs text-body mt-0.5 leading-relaxed">{STOCK_LOCATIONS[value].summary}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <ul className="mt-3 text-xs text-body leading-relaxed list-disc pl-5 space-y-1">
                  {stockLocation === 'cn' ? (
                    <>
                      <li>국제운송비는 출고를 신청할 때마다 그 출고분의 무게·부피로 견적을 내고, 결제하시면 출고됩니다.</li>
                      <li>보관은 입고일부터 {PARTNER_STORAGE_DAYS.stocked}일까지입니다. 그 뒤에도 남은 상품에는 보관료가 청구되거나 폐기될 수 있으니 기한 안에 모두 출고해 주세요.</li>
                    </>
                  ) : (
                    <>
                      <li>국제운송비는 전체 수량으로 한 번 견적·결제하고, 통관을 마친 상품을 한국 창고(경기 군포)에 보관합니다.</li>
                      <li>출고를 신청할 때마다 국내 출고비(택배비·작업비)를 견적으로 안내하고, 결제하시면 국내 택배로 보냅니다.</li>
                      <li>{krStorageNotice || '창고 보관료는 보관 기간과 부피에 따라 달라집니다. 주문 후 담당자가 1:1 상담으로 안내합니다.'}</li>
                    </>
                  )}
                  <li>아래에 입력한 배송지는 기본 배송지로 쓰이고, 출고를 신청할 때 다른 주소로 바꿀 수 있습니다.</li>
                  <li>쿠팡 로켓그로스 입고와는 함께 신청할 수 없습니다.</li>
                </ul>
              </>
            )}
          </section>

          {/* 쿠팡 로켓그로스 입고 대행 */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="text-sm font-semibold mb-1">쿠팡 로켓그로스 입고 <span className="font-normal text-muted">(선택)</span></h2>
            <p className="text-xs text-body mb-3 leading-relaxed">
              물류센터에서 상품마다 쿠팡 바코드 라벨과 원산지 표시를 붙여 쿠팡 물류센터로 바로 입고합니다. 작업비는 국제운송비 견적에 함께 안내됩니다.
            </p>
            <label
              htmlFor="opt-rocket"
              className={`flex items-start gap-3 min-h-11 p-3 border rounded-[var(--radius-sm)] cursor-pointer transition-colors ${
                rocketGrowth ? 'border-ink bg-surface-soft' : 'border-hairline hover:border-ink'
              }`}
            >
              <input
                id="opt-rocket"
                type="checkbox"
                checked={rocketGrowth}
                onChange={(e) => {
                  setRocketGrowth(e.target.checked);
                  if (e.target.checked) setStockHold(false);
                }}
                className="w-5 h-5 mt-0.5 flex-shrink-0 accent-[var(--color-primary)]"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">로켓그로스 입고로 진행</span>
                <span className="block text-xs text-body mt-0.5 leading-relaxed">쿠팡 윙에서 입고를 먼저 생성하고, 배송지에는 배정받은 쿠팡 물류센터 주소를 넣어 주세요.</span>
              </span>
            </label>
            {rocketGrowth && (
              <div className="mt-4 space-y-4">
                {items.map((item, index) => {
                  const key = `${item.product_id}:${item.sku_id || ''}`;
                  const info = rocketInfo[key] || { barcode: '', label: '' };
                  const setInfo = (patch: Partial<{ barcode: string; label: string }>) =>
                    setRocketInfo((prev) => ({ ...prev, [key]: { ...info, ...patch } }));
                  return (
                    <div key={key} className="border-t border-hairline pt-4 first:border-t-0 first:pt-0">
                      <p className="text-sm text-ink line-clamp-2">{item.title}</p>
                      {item.sku_name && <p className="text-xs text-muted mt-0.5">{item.sku_name}</p>}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                        <div>
                          <label htmlFor={`rocket_barcode_${index}`} className={labelCls}>쿠팡 바코드 번호 <span className="text-error">*</span></label>
                          <input
                            id={`rocket_barcode_${index}`}
                            name={`rocket_barcode_${index}`}
                            value={info.barcode}
                            onChange={(e) => setInfo({ barcode: e.target.value.slice(0, 40) })}
                            placeholder="예: S0012345678901"
                            autoCapitalize="characters"
                            autoComplete="off"
                            aria-invalid={invalid(`rocket_barcode_${index}`)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label htmlFor={`rocket_label_${index}`} className={labelCls}>라벨 상품명</label>
                          <input
                            id={`rocket_label_${index}`}
                            value={info.label}
                            onChange={(e) => setInfo({ label: e.target.value.slice(0, 100) })}
                            placeholder="비워 두면 상품명으로 인쇄됩니다"
                            className={inputCls}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
                <ul className="text-xs text-body leading-relaxed list-disc pl-5 space-y-1">
                  <li>쿠팡에서 내려받은 상품 바코드 파일, 물류 부착 서류, 박스 동봉 서류는 주문 후 1:1 상담으로 보내 주세요. 서류가 있어야 출고됩니다.</li>
                  <li>입고 사진(도착 운송장·상자·상품)과 바코드·원산지 부착 사진을 확인하실 수 있습니다. 쿠팡 입고 규정에 맞는지는 주문자가 확인해야 합니다.</li>
                  <li>새 상자 포장, 파렛트 작업 등이 필요하면 요청사항에 적어 주세요.</li>
                </ul>
              </div>
            )}
          </section>

          {/* 사업자 정보 (필수) */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold mb-1">
              <Building2 className="w-4 h-4 text-primary" /> 사업자 정보 <span className="text-error">*</span>
            </h2>
            <p className="text-xs text-body mb-4">
              소싱 주문은 사업자 회원 전용입니다. 세금계산서 발행과 수입 신고에 쓰이므로 사업자등록증과 동일하게 입력해주세요.
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="biz_company_name" className={labelCls}>상호 (회사명)</label>
                <input id="biz_company_name" name="biz_company_name" className={inputCls} autoComplete="organization" aria-invalid={invalid('biz_company_name')} value={business.company_name} onChange={(e) => setBiz('company_name', e.target.value)} />
              </div>
              <div>
                <label htmlFor="biz_registration_number" className={labelCls}>사업자등록번호</label>
                <input
                  id="biz_registration_number"
                  name="biz_registration_number"
                  className={inputCls}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="000-00-00000"
                  aria-invalid={invalid('biz_registration_number')}
                  value={business.registration_number}
                  onChange={(e) => {
                    // 숫자만 받아 000-00-00000 형태로 보여준다
                    const d = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setBiz('registration_number', [d.slice(0, 3), d.slice(3, 5), d.slice(5)].filter(Boolean).join('-'));
                  }}
                />
              </div>
              <div>
                <label htmlFor="biz_representative" className={labelCls}>대표자명</label>
                <input id="biz_representative" name="biz_representative" className={inputCls} autoComplete="off" aria-invalid={invalid('biz_representative')} value={business.representative} onChange={(e) => setBiz('representative', e.target.value)} />
              </div>
              <div className="hidden sm:block" />
              <div>
                <label htmlFor="biz_business_type" className={labelCls}>업태</label>
                <input id="biz_business_type" name="biz_business_type" className={inputCls} autoComplete="off" placeholder="예: 도소매" aria-invalid={invalid('biz_business_type')} value={business.business_type} onChange={(e) => setBiz('business_type', e.target.value)} />
              </div>
              <div>
                <label htmlFor="biz_business_item" className={labelCls}>종목</label>
                <input id="biz_business_item" name="biz_business_item" className={inputCls} autoComplete="off" placeholder="예: 전자상거래" aria-invalid={invalid('biz_business_item')} value={business.business_item} onChange={(e) => setBiz('business_item', e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="biz_address" className={labelCls}>사업장 주소</label>
                <div className="flex gap-2">
                  <input
                    id="biz_address"
                    name="biz_address"
                    className={inputCls}
                    autoComplete="off"
                    placeholder="주소 찾기 후 상세주소를 이어서 입력"
                    aria-invalid={invalid('biz_address')}
                    value={business.address}
                    onChange={(e) => setBiz('address', e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleBizAddressSearch}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-[var(--radius-sm)] border border-ink text-sm font-medium text-ink hover:bg-surface-soft transition-colors whitespace-nowrap"
                  >
                    <Search className="w-4 h-4" />
                    주소 찾기
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 약관 동의 */}
          <section className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5">
            <h2 className="text-sm font-semibold mb-3">약관 동의 <span className="text-error">*</span></h2>

            <div className="bg-surface-soft rounded-[var(--radius-sm)] p-3 mb-3 text-xs text-body leading-relaxed">
              <strong className="text-ink">쿠팡 로켓그로스 입고 안내</strong><br />
              소싱한 상품을 쿠팡 로켓그로스로 입고하실 경우 원산지 표시(예: Made in China), 상품/박스 바코드 부착,
              쿠팡 입고·포장·라벨 규정 준수가 필요합니다. 관련 준비 및 규정 위반에 따른 책임은 셀러(주문자)에게 있으며,
              본 서비스는 1688 소싱·통관·배송 대행과, 신청 시 물류센터의 바코드·원산지 부착 작업 전달만 제공합니다.
            </div>

            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2.5 cursor-pointer min-h-11">
                <input type="checkbox" name="agree_terms" checked={agree.terms} onChange={(e) => setAgree((prev) => ({ ...prev, terms: e.target.checked }))} className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)]" />
                <span className="text-ink">[필수] <Link href="/terms" target="_blank" className="text-primary-active underline">이용약관</Link>에 동의합니다</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer min-h-11">
                <input type="checkbox" name="agree_privacy" checked={agree.privacy} onChange={(e) => setAgree((prev) => ({ ...prev, privacy: e.target.checked }))} className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)]" />
                <span className="text-ink">[필수] <Link href="/privacy" target="_blank" className="text-primary-active underline">개인정보 처리방침</Link>에 동의합니다</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer min-h-11">
                <input type="checkbox" name="agree_coupang" checked={agree.coupang} onChange={(e) => setAgree((prev) => ({ ...prev, coupang: e.target.checked }))} className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)]" />
                <span className="text-ink">[필수] 쿠팡 로켓그로스 입고 안내를 확인했습니다</span>
              </label>
            </div>
          </section>
        </div>

        {/* 결제 요약 */}
        <div className="lg:col-span-1">
          <div className="bg-canvas border border-hairline rounded-[var(--radius-md)] p-5 sticky top-20">
            <h2 className="text-sm font-semibold mb-4">결제 요약</h2>
            <div className="space-y-2.5 text-sm mb-4">
              <div className="flex justify-between">
                <span className="text-muted">상품 금액 ({items.length})</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">국내 배송비</span>
                <span>{formatPrice(DOMESTIC_SHIPPING_FEE)}</span>
              </div>
              {remoteSurcharge > 0 && (
                <div className="flex justify-between text-warning">
                  <span>제주·도서산간 할증</span>
                  <span>+{formatPrice(remoteSurcharge)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted">국제운송 · 통관비 ({SHIPPING_METHODS[shippingMethod].label})</span>
                <span className="text-body">{stockHold && stockLocation === 'cn' ? '출고 신청마다 견적' : '입고 후 견적'}</span>
              </div>
              <div className="border-t border-hairline pt-2.5 flex justify-between font-bold text-base">
                <span>지금 결제할 금액</span>
                <span className="text-primary-active">{formatPrice(total)}</span>
              </div>
              <p className="text-xs text-body leading-relaxed">
                국제운송비와 통관비(관·부가세)는 이 금액에 포함되어 있지 않습니다. 상품이 중국 물류센터에 입고되어 무게·부피가 확인되면 주문 내역에 견적을 올려 드리고, 결제하시면 한국으로 출고됩니다.
              </p>
            </div>

            {/* 결제수단 선택 */}
            <div className="mb-4">
              <p className="text-sm font-semibold mb-2">결제수단</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayMethod('CARD')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 border rounded-[var(--radius-sm)] text-sm font-medium transition-colors ${
                    payMethod === 'CARD'
                      ? 'border-ink bg-surface-soft text-ink'
                      : 'border-hairline text-muted hover:border-ink'
                  }`}
                >
                  <CreditCard className="w-4 h-4" /> 카드결제
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod('EASY_PAY')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 border rounded-[var(--radius-sm)] text-sm font-medium transition-colors ${
                    payMethod === 'EASY_PAY'
                      ? 'border-ink bg-surface-soft text-ink'
                      : 'border-hairline text-muted hover:border-ink'
                  }`}
                >
                  <Wallet className="w-4 h-4" /> 간편결제
                </button>
              </div>
            </div>

            <Button type="submit" className="w-full hidden lg:inline-flex" isLoading={submitting}>
              {formatPrice(total)} 결제하기
            </Button>
          </div>
        </div>
      </form>

      {/* 모바일: 긴 입력 폼 아래까지 내려가지 않아도 금액 확인·결제가 가능하도록 하단 고정 */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-canvas px-4 pt-3 pb-[calc(0.75rem+var(--safe-area-bottom))] flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-body leading-tight">지금 결제 · 국제운송비 별도</p>
          <p className="text-lg font-bold text-ink leading-tight">{formatPrice(total)}</p>
        </div>
        <Button type="submit" form="checkout-form" size="lg" isLoading={submitting} className="flex-shrink-0">
          결제하기
        </Button>
      </div>
    </div>
  );
}
