import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { sendPushToAdmins } from '@/lib/push';
import {
  MAX_RELEASES_PER_ORDER,
  canRequestRelease,
  remainingStock,
  toCustomerRelease,
  type StockRelease,
  type StockReleaseItem,
} from '@/lib/stock-release';
import type { SourcingOrderItem, SourcingOrderStatus } from '@/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** 보관 주문의 출고 신청 목록 (본인 주문만) */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!UUID.test(id)) return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });

  // stock_releases 는 service role 전용이라, 본인 것만 걸러서 읽는다
  const { data, error } = await createAdminClient()
    .from('stock_releases')
    .select('*')
    .eq('order_id', id)
    .eq('user_id', user.id)
    .order('release_no', { ascending: true });
  if (error) return NextResponse.json({ error: '출고 신청을 불러오지 못했습니다.' }, { status: 500 });
  return NextResponse.json((data ?? []).map((row) => toCustomerRelease(row)));
}

/**
 * 출고 신청: 보관 중인 상품에서 받을 수량과 배송지를 정해 신청한다.
 * 운송비는 담당자가 견적을 올린 뒤 결제한다 (paymentId = 주문번호-REL{순번}).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!UUID.test(id)) return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.items)) {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const { data: order } = await supabase
    .from('sourcing_orders')
    .select('id, order_number, status, fulfillment_stage, stock_hold, stock_location, items, shipping_address')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });
  if (!order.stock_hold) return NextResponse.json({ error: '보관 주문이 아닙니다.' }, { status: 400 });
  if (!canRequestRelease({ ...order, status: order.status as SourcingOrderStatus })) {
    return NextResponse.json({ error: '상품이 창고에 입고된 뒤에 출고를 신청할 수 있습니다.' }, { status: 409 });
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('stock_releases')
    .select('release_no, items, status')
    .eq('order_id', order.id);
  const releases = (existing ?? []) as unknown as Pick<StockRelease, 'release_no' | 'items' | 'status'>[];
  if (releases.length >= MAX_RELEASES_PER_ORDER) {
    return NextResponse.json({ error: '출고 신청 횟수가 너무 많습니다. 1:1 상담으로 문의해주세요.' }, { status: 409 });
  }

  const orderItems = (order.items ?? []) as unknown as SourcingOrderItem[];
  const left = remainingStock(orderItems, releases);
  const wanted = new Map<number, number>();
  for (const raw of body.items as unknown[]) {
    const line = raw as Partial<StockReleaseItem>;
    const index = Number(line?.index);
    const quantity = Number(line?.quantity);
    if (!Number.isInteger(index) || index < 0 || index >= orderItems.length) {
      return NextResponse.json({ error: '출고할 상품이 올바르지 않습니다.' }, { status: 400 });
    }
    if (!Number.isInteger(quantity) || quantity < 0) {
      return NextResponse.json({ error: '출고 수량이 올바르지 않습니다.' }, { status: 400 });
    }
    if (quantity > 0) wanted.set(index, (wanted.get(index) ?? 0) + quantity);
  }
  if (!wanted.size) return NextResponse.json({ error: '출고할 수량을 입력해주세요.' }, { status: 400 });
  for (const [index, quantity] of wanted) {
    if (quantity > left[index]) {
      return NextResponse.json({ error: `남은 보관 수량보다 많이 신청했습니다. (${orderItems[index].title.slice(0, 30)}: ${left[index]}개 남음)` }, { status: 409 });
    }
  }

  // 배송지: 따로 보내지 않으면 주문 배송지 그대로
  const base = (order.shipping_address ?? {}) as Record<string, unknown>;
  const input = (body.shipping_address ?? {}) as Record<string, unknown>;
  const address = {
    name: text(input.name, 50) || text(base.name, 50),
    phone: text(input.phone, 30) || text(base.phone, 30),
    postal_code: text(input.postal_code, 10) || text(base.postal_code, 10),
    address: text(input.address, 200) || text(base.address, 200),
    detail_address: 'detail_address' in input ? text(input.detail_address, 200) : text(base.detail_address, 200),
  };
  if (!address.name || !address.phone || !address.postal_code || !address.address) {
    return NextResponse.json({ error: '받는 분, 연락처, 우편번호, 주소를 확인해주세요.' }, { status: 400 });
  }
  if (!/^[0-9+\-\s()]{8,20}$/.test(address.phone) || !/^\d{5}$/.test(address.postal_code)) {
    return NextResponse.json({ error: '연락처 또는 우편번호 형식이 올바르지 않습니다.' }, { status: 400 });
  }

  const releaseNo = releases.reduce((max, r) => Math.max(max, r.release_no), 0) + 1;
  const { data: created, error } = await admin
    .from('stock_releases')
    .insert({
      order_id: order.id,
      user_id: user.id,
      release_no: releaseNo,
      items: [...wanted].map(([index, quantity]) => ({ index, quantity })),
      shipping_address: address,
      shipping_method: body.shipping_method === 'air' ? 'air' : 'sea',
      note: text(body.note, 300) || null,
    })
    .select()
    .single();
  if (error) {
    // 동시에 두 번 신청해 순번이 겹친 경우
    if (error.code === '23505') return NextResponse.json({ error: '방금 다른 출고 신청이 접수되었습니다. 화면을 새로 고친 뒤 다시 신청해주세요.' }, { status: 409 });
    return NextResponse.json({ error: '출고 신청을 저장하지 못했습니다.' }, { status: 500 });
  }

  // 동시 신청으로 남은 수량을 넘겼으면 방금 만든 신청을 취소한다
  const { data: after } = await admin.from('stock_releases').select('items, status').eq('order_id', order.id);
  const total = orderItems.map((item) => item.quantity);
  for (const r of (after ?? []) as unknown as Pick<StockRelease, 'items' | 'status'>[]) {
    if (r.status === 'cancelled') continue;
    for (const line of r.items ?? []) if (line.index < total.length) total[line.index] -= line.quantity;
  }
  if (total.some((n) => n < 0)) {
    await admin.from('stock_releases').update({ status: 'cancelled' }).eq('id', created.id);
    return NextResponse.json({ error: '남은 보관 수량보다 많이 신청했습니다. 화면을 새로 고친 뒤 다시 신청해주세요.' }, { status: 409 });
  }

  await sendPushToAdmins({
    title: '보관 재고 출고 신청',
    body: `주문 ${order.order_number} · ${releaseNo}차 출고 — 출고비 견적을 올려 주세요.`,
    url: `/admin/sourcing-orders?q=${encodeURIComponent(order.order_number)}`,
  }).catch(() => {});

  return NextResponse.json(toCustomerRelease(created), { status: 201 });
}

/** 결제 전(견적 준비 중·결제 대기) 출고 신청을 고객이 취소한다. ?release_id= */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  const releaseId = request.nextUrl.searchParams.get('release_id') || '';
  if (!UUID.test(id) || !UUID.test(releaseId)) return NextResponse.json({ error: '출고 신청을 찾을 수 없습니다.' }, { status: 404 });

  const { data: updated, error } = await createAdminClient()
    .from('stock_releases')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', releaseId)
    .eq('order_id', id)
    .eq('user_id', user.id)
    .in('status', ['requested', 'quoted'])
    .is('paid_at', null)
    .select('id')
    .maybeSingle();
  if (error) return NextResponse.json({ error: '출고 신청을 취소하지 못했습니다.' }, { status: 500 });
  if (!updated) return NextResponse.json({ error: '결제한 출고 신청은 1:1 상담으로 문의해주세요.' }, { status: 409 });
  return NextResponse.json({ success: true });
}
