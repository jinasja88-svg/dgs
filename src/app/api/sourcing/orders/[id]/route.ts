import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { toCustomerOrder } from '@/lib/fulfillment';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  // 결제 실패 화면 등에서는 주문번호만 알고 있으므로 id(uuid)와 주문번호 둘 다 받는다
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const { data, error } = await supabase
    .from('sourcing_orders')
    .select('*')
    .eq(isUuid ? 'id' : 'order_number', id)
    .eq('user_id', user.id)
    .single();

  if (error) {
    return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });
  }

  return NextResponse.json(toCustomerOrder(data));
}

// 일반 사용자가 변경 가능한 필드 (취소만 허용)
const USER_ALLOWED_FIELDS = ['status'] as const;
// 유효한 상태 전이 맵. 결제 완료 주문은 환불이 따라야 하므로 사용자가 직접 취소할 수 없다 (고객센터 처리).
const VALID_STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['cancelled'],
  paid: [],
  purchasing: [],
  shipping: [],
  delivered: [],
  cancelled: [],
};

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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

  // 현재 주문 조회
  const { data: currentOrder } = await supabase
    .from('sourcing_orders')
    .select('status')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (!currentOrder) {
    return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });
  }

  // 일반 사용자는 허용된 필드만 변경 가능
  const updateData: Record<string, unknown> = {};
  for (const key of USER_ALLOWED_FIELDS) {
    if (key in body) updateData[key] = body[key];
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: '변경할 항목이 없습니다.' }, { status: 400 });
  }

  // 상태 전이 검증
  if (updateData.status) {
    const allowed = VALID_STATUS_TRANSITIONS[currentOrder.status] || [];
    if (!allowed.includes(updateData.status as string)) {
      return NextResponse.json({
        error: currentOrder.status === 'paid'
          ? '결제가 완료된 주문은 고객센터를 통해 취소·환불을 요청해주세요.'
          : '현재 주문 상태에서는 변경할 수 없습니다.',
      }, { status: 400 });
    }
  }

  // 주문 UPDATE는 RLS로 사용자에게 막혀 있으므로, 소유자·상태 전이 검증 후 service role로 반영
  const { data, error } = await createAdminClient()
    .from('sourcing_orders')
    .update(updateData)
    .eq('id', id)
    .eq('user_id', user.id)
    .eq('status', currentOrder.status) // 조회 이후 상태가 바뀌었으면 반영하지 않음
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: '주문을 변경하지 못했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 });
  }

  return NextResponse.json(data);
}
