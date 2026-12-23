import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import type { IntlRate } from '@/lib/intl-rates';

async function requireAdmin() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  return null;
}

/** 국제운송비 요율표 (배송 방식별 무게 구간) */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { data, error } = await createAdminClient()
    .from('intl_shipping_rates')
    .select('method, max_weight_kg, fee_krw')
    .order('method')
    .order('max_weight_kg');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ rates: data ?? [] });
}

/** 한 배송 방식의 요율 구간을 통째로 바꾼다. body: { method, rates: [{ max_weight_kg, fee_krw }] } */
export async function PUT(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const method = body?.method;
  if (method !== 'sea' && method !== 'air') return NextResponse.json({ error: '배송 방식이 올바르지 않습니다.' }, { status: 400 });
  if (!Array.isArray(body.rates) || body.rates.length > 200) return NextResponse.json({ error: '요율 구간이 올바르지 않습니다.' }, { status: 400 });

  const byWeight = new Map<number, IntlRate>();
  for (const r of body.rates as Partial<IntlRate>[]) {
    const kg = Math.round(Number(r.max_weight_kg) * 100) / 100;
    const fee = Math.round(Number(r.fee_krw));
    if (!(kg > 0 && kg < 100000) || !(fee >= 0 && fee <= 100_000_000)) {
      return NextResponse.json({ error: '무게 또는 금액이 올바르지 않은 구간이 있습니다.' }, { status: 400 });
    }
    byWeight.set(kg, { method, max_weight_kg: kg, fee_krw: fee });
  }

  const admin = createAdminClient();
  const { error: deleteError } = await admin.from('intl_shipping_rates').delete().eq('method', method);
  if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 });
  const rows = [...byWeight.values()];
  if (rows.length) {
    const { error } = await admin.from('intl_shipping_rates').insert(rows);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, count: rows.length });
}
