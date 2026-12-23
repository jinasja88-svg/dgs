import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { generateOrderNumber } from '@/lib/utils';
import { getDomesticShippingFee } from '@/lib/shipping';
import { verifyOrderItemPrices, OrderPriceError } from '@/lib/sourcing/order-pricing';
import { isValidProductId } from '@/lib/sourcing/product-id';
import { ORDERS_PAUSED, ORDERS_PAUSED_MESSAGE } from '@/lib/ordering';
import { isShippingMethod, toCustomerOrder } from '@/lib/fulfillment';
import type { BusinessInfo } from '@/types';

const MAX_ORDER_ITEMS = 50; // 장바구니 최대 종수와 동일
const MAX_ITEM_QUANTITY = 1_000_000;


function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('sourcing_orders')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json((data ?? []).map(toCustomerOrder));
}

export async function POST(request: NextRequest) {
  if (ORDERS_PAUSED) {
    return NextResponse.json({ error: ORDERS_PAUSED_MESSAGE, code: 'ORDERS_PAUSED' }, { status: 403 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const {
    items: rawItems,
    shipping_address,
    save_shipping_address,
    shipping_address_label,
    business_info,
    terms_agreed,
    idempotency_key,
    shipping_method,
    packing_reinforce,
    insurance_requested,
    request_note,
    rocket_growth,
    stock_hold,
    stock_location,
  } = body as {
    items: Array<{ product_id: string; title: string; image: string; sku_id?: string; sku_name?: string; quantity: number; price_cny: number; price_krw: number; rocket_barcode?: string; rocket_label_name?: string }>;
    shipping_address: {
      name?: string;
      recipient?: string;
      phone?: string;
      address?: string;
      detail_address?: string;
      address_detail?: string;
      postal_code?: string;
    } | null;
    save_shipping_address?: boolean;
    shipping_address_label?: string;
    business_info: Partial<BusinessInfo> | null;
    terms_agreed: { terms?: boolean; privacy?: boolean; coupang?: boolean } | null;
    idempotency_key?: string;
    shipping_method?: string;
    packing_reinforce?: boolean;
    insurance_requested?: boolean;
    request_note?: string;
    rocket_growth?: boolean;
    stock_hold?: boolean;
    stock_location?: string;
  };
  const idempotencyKey =
    typeof idempotency_key === 'string' && /^[\w-]{8,64}$/.test(idempotency_key) ? idempotency_key : null;

  // 같은 체크아웃 시도에서 이미 만든 주문이 있으면 그대로 반환 (재전송·더블클릭)
  if (idempotencyKey) {
    const { data: existingOrder } = await supabase
      .from('sourcing_orders')
      .select('*')
      .eq('user_id', user.id)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();
    if (existingOrder) return NextResponse.json(existingOrder, { status: 200 });
  }

  // 입력값 검증
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return NextResponse.json({ error: '주문 상품이 없습니다.' }, { status: 400 });
  }

  if (rawItems.length > MAX_ORDER_ITEMS) {
    return NextResponse.json({ error: `한 번에 주문할 수 있는 상품은 최대 ${MAX_ORDER_ITEMS}종입니다.` }, { status: 400 });
  }

  for (const item of rawItems) {
    if (
      !item ||
      !isValidProductId(String(item.product_id ?? '')) ||
      !item.title ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > MAX_ITEM_QUANTITY
    ) {
      return NextResponse.json({ error: '상품 정보가 올바르지 않습니다.' }, { status: 400 });
    }
    if (!isPositiveFinite(item.price_cny) || !isPositiveFinite(item.price_krw)) {
      return NextResponse.json({ error: '상품 가격이 올바르지 않습니다.' }, { status: 400 });
    }
  }

  // 저장할 필드만 골라내고 수량은 정수로 고정
  const requestedItems = rawItems.map((item) => ({
    product_id: String(item.product_id),
    title: String(item.title).slice(0, 300),
    image: typeof item.image === 'string' && /^https?:\/\//.test(item.image) ? item.image.slice(0, 1000) : '',
    sku_id: typeof item.sku_id === 'string' && item.sku_id ? item.sku_id.slice(0, 64) : undefined,
    sku_name: typeof item.sku_name === 'string' ? item.sku_name.slice(0, 300) : undefined,
    quantity: item.quantity,
    price_cny: item.price_cny,
    price_krw: Math.round(item.price_krw),
  }));

  // 단가·옵션·최소수량은 1688 원장과 대조하고, 합계는 서버에서 계산 (클라이언트 합계 신뢰하지 않음)
  let items: typeof requestedItems;
  try {
    items = await verifyOrderItemPrices(requestedItems);
  } catch (err) {
    if (err instanceof OrderPriceError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
  // 로켓그로스 입고 신청: 상품마다 쿠팡 바코드가 있어야 물류센터에서 라벨을 붙일 수 있다
  const isRocket = rocket_growth === true;
  if (isRocket) {
    const rocketInfo = new Map<string, { barcode: string; label: string }>();
    for (const raw of rawItems) {
      const barcode = typeof raw.rocket_barcode === 'string' ? raw.rocket_barcode.replace(/\s+/g, '').slice(0, 40) : '';
      if (!/^[A-Za-z0-9-]{6,40}$/.test(barcode)) {
        return NextResponse.json({ error: '로켓그로스 입고 상품의 쿠팡 바코드 번호를 모두 입력해주세요.' }, { status: 400 });
      }
      const label = typeof raw.rocket_label_name === 'string' ? raw.rocket_label_name.trim().slice(0, 100) : '';
      rocketInfo.set(`${raw.product_id}:${raw.sku_id || ''}`, { barcode, label });
    }
    items = items.map((item) => {
      const info = rocketInfo.get(`${item.product_id}:${item.sku_id || ''}`);
      return info ? { ...item, rocket_barcode: info.barcode, rocket_label_name: info.label || item.title.slice(0, 100) } : item;
    });
  }
  const total_krw = items.reduce((sum, i) => sum + i.price_krw * i.quantity, 0);
  const total_cny = Math.round(items.reduce((sum, i) => sum + i.price_cny * i.quantity, 0) * 100) / 100;

  const normalizedShippingAddress = {
    name: clean(shipping_address?.name) || clean(shipping_address?.recipient),
    phone: clean(shipping_address?.phone),
    address: clean(shipping_address?.address),
    detail_address: clean(shipping_address?.detail_address) || clean(shipping_address?.address_detail),
    postal_code: clean(shipping_address?.postal_code),
  };

  // 배송지 검증 (필수)
  if (!normalizedShippingAddress.name || !normalizedShippingAddress.phone || !normalizedShippingAddress.address) {
    return NextResponse.json({ error: '배송지 정보를 입력해주세요.' }, { status: 400 });
  }

  // 사업자정보 검증 (B2B 필수)
  const normalizedBusinessInfo: BusinessInfo = {
    company_name: clean(business_info?.company_name),
    registration_number: clean(business_info?.registration_number).replace(/\D/g, ''),
    representative: clean(business_info?.representative),
    business_type: clean(business_info?.business_type),
    business_item: clean(business_info?.business_item),
    address: clean(business_info?.address),
  };
  const regDigits = normalizedBusinessInfo.registration_number;
  if (
    !business_info ||
    !normalizedBusinessInfo.company_name ||
    !normalizedBusinessInfo.representative ||
    !normalizedBusinessInfo.business_type ||
    !normalizedBusinessInfo.business_item ||
    !normalizedBusinessInfo.address ||
    regDigits.length !== 10
  ) {
    return NextResponse.json({ error: '사업자 정보를 모두 정확히 입력해주세요. (사업자등록번호 10자리)' }, { status: 400 });
  }

  // 약관 동의 검증 (이용약관/개인정보/쿠팡 로켓그로스)
  if (!terms_agreed || !terms_agreed.terms || !terms_agreed.privacy || !terms_agreed.coupang) {
    return NextResponse.json({ error: '필수 약관에 모두 동의해주세요.' }, { status: 400 });
  }

  // 배송비는 서버에서 배송지 기반으로 재계산 (클라이언트 값 신뢰하지 않음)
  const shipping_fee = getDomesticShippingFee(normalizedShippingAddress);

  const savedBusinessInfo: BusinessInfo = {
    company_name: normalizedBusinessInfo.company_name,
    registration_number: regDigits.replace(/(\d{3})(\d{2})(\d{5})/, '$1-$2-$3'),
    representative: normalizedBusinessInfo.representative,
    business_type: normalizedBusinessInfo.business_type,
    business_item: normalizedBusinessInfo.business_item,
    address: normalizedBusinessInfo.address,
  };

  // 최근 10초 내 동일 사용자의 주문이 있는지 확인 (중복 방지)
  const { data: recentOrder } = await supabase
    .from('sourcing_orders')
    .select('id')
    .eq('user_id', user.id)
    .gte('created_at', new Date(Date.now() - 10000).toISOString())
    .limit(1)
    .single();

  if (recentOrder) {
    return NextResponse.json({ error: '잠시 후 다시 시도해주세요. (중복 주문 방지)' }, { status: 429 });
  }

  // 주문 INSERT는 RLS로 사용자에게 막혀 있으므로, 위에서 검증을 마친 뒤 service role로 기록
  const { data, error } = await createAdminClient()
    .from('sourcing_orders')
    .insert({
      user_id: user.id,
      order_number: generateOrderNumber(),
      items,
      total_cny,
      total_krw,
      service_fee: 0,
      shipping_fee,
      shipping_method: isShippingMethod(shipping_method) ? shipping_method : 'sea',
      packing_reinforce: packing_reinforce === true,
      insurance_requested: insurance_requested === true,
      request_note: typeof request_note === 'string' && request_note.trim() ? request_note.trim().slice(0, 500) : null,
      rocket_growth: isRocket,
      // 물류센터 보관 후 나눠 받기 — 로켓그로스 입고와 함께 쓸 수 없다
      stock_hold: stock_hold === true && !isRocket,
      stock_location: stock_hold === true && !isRocket && stock_location === 'kr' ? 'kr' : 'cn',
      shipping_address: normalizedShippingAddress,
      business_info: savedBusinessInfo,
      idempotency_key: idempotencyKey,
      terms_agreed: {
        terms: true,
        privacy: true,
        coupang: true,
        agreed_at: new Date().toISOString(),
      },
    })
    .select()
    .single();

  if (error) {
    // 동시에 들어온 같은 키의 요청이 먼저 INSERT 했으면(unique 위반) 그 주문을 반환
    if (error.code === '23505' && idempotencyKey) {
      const { data: raced } = await supabase
        .from('sourcing_orders')
        .select('*')
        .eq('user_id', user.id)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (raced) return NextResponse.json(raced, { status: 200 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // 다음 주문 자동 입력을 위한 저장 (실패해도 주문에는 영향 없음)
  try {
    // 1) 사업자 정보 → 프로필에 저장 (체크아웃 프리필용)
    await supabase
      .from('profiles')
      .update({ business_info: savedBusinessInfo })
      .eq('id', user.id);

    // 2) 직접 입력한 배송지면 저장 목록에 자동 추가 (중복 제외)
    if (save_shipping_address !== false) {
      const { data: existing } = await supabase
        .from('shipping_addresses')
        .select('id, recipient, phone, address, address_detail')
        .eq('user_id', user.id);

      const norm = (s?: string | null) => (s || '').replace(/\s+/g, ' ').trim();
      const isDuplicate = (existing ?? []).some(
        (a) =>
          norm(a.recipient) === norm(normalizedShippingAddress.name) &&
          norm(a.phone) === norm(normalizedShippingAddress.phone) &&
          norm(a.address) === norm(normalizedShippingAddress.address) &&
          norm(a.address_detail) === norm(normalizedShippingAddress.detail_address)
      );

      if (!isDuplicate) {
        await supabase.from('shipping_addresses').insert({
          user_id: user.id,
          label: clean(shipping_address_label) || '최근 배송지',
          recipient: normalizedShippingAddress.name,
          phone: normalizedShippingAddress.phone,
          address: normalizedShippingAddress.address,
          address_detail: normalizedShippingAddress.detail_address || null,
          postal_code: normalizedShippingAddress.postal_code || null,
          is_default: (existing ?? []).length === 0, // 첫 배송지는 기본으로
        });
      }
    }
  } catch {
    // 프리필 저장 실패는 무시
  }

  return NextResponse.json(data, { status: 201 });
}
