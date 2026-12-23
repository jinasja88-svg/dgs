import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 보관 재고 출고 신청 목록 (관리자).
 * ?order_id= 한 주문의 신청 전체. 없으면 처리할 것(견적 대기·출고 대기)만, 주문번호와 함께.
 */
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });

  const admin = createAdminClient();
  const orderId = request.nextUrl.searchParams.get('order_id');
  if (orderId) {
    if (!UUID.test(orderId)) return NextResponse.json([], { status: 200 });
    const { data, error } = await admin
      .from('stock_releases')
      .select('*')
      .eq('order_id', orderId)
      .order('release_no', { ascending: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data ?? []);
  }

  const { data, error } = await admin
    .from('stock_releases')
    .select('id, order_id, release_no, status, fee_krw, created_at, paid_at, exported_at, sourcing_orders(order_number)')
    .in('status', ['requested', 'paid'])
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

/**
 * 보관 주문의 상품별 재고번호 저장. body: { order_id, stock_nos: string[] } (주문 items 순서).
 * 재고번호는 파트너 재고 등록 뒤에 나오는 번호(S…)이고, 출고 신청서의 '재고번호' 열에 들어간다.
 */
export async function PUT(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (!body || !UUID.test(String(body.order_id || '')) || !Array.isArray(body.stock_nos)) {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }
  const admin = createAdminClient();
  const { data: order } = await admin.from('sourcing_orders').select('id, items, stock_hold').eq('id', body.order_id).maybeSingle();
  if (!order) return NextResponse.json({ error: '주문을 찾을 수 없습니다.' }, { status: 404 });
  if (!order.stock_hold) return NextResponse.json({ error: '보관 주문이 아닙니다.' }, { status: 400 });

  const items = ((order.items ?? []) as unknown as Record<string, unknown>[]).map((item, index) => {
    const raw = body.stock_nos[index];
    const stockNo = typeof raw === 'string' ? raw.trim().slice(0, 30) : '';
    const next = { ...item };
    if (/^[A-Za-z0-9-]{1,30}$/.test(stockNo)) next.stock_no = stockNo;
    else delete next.stock_no;
    return next;
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await admin.from('sourcing_orders').update({ items: items as any }).eq('id', order.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items });
}
