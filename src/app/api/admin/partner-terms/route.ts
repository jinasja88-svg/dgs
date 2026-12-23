import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import { DEFAULT_PARTNER_TERMS, type PartnerTerms } from '@/lib/intl-rates';

async function requireAdmin() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  return null;
}

const FIELDS = 'purchase_fee_rate, purchase_rebate_rate, shipping_rebate_rate, rebate_active, b2b_note, kr_release_base_fee, kr_storage_notice, kr_inbound_note, updated_at';

function toTerms(row: Record<string, unknown> | null): PartnerTerms {
  if (!row) return DEFAULT_PARTNER_TERMS;
  return {
    purchase_fee_rate: Number(row.purchase_fee_rate),
    purchase_rebate_rate: Number(row.purchase_rebate_rate),
    shipping_rebate_rate: Number(row.shipping_rebate_rate),
    rebate_active: row.rebate_active === true,
    b2b_note: typeof row.b2b_note === 'string' ? row.b2b_note : null,
    kr_release_base_fee: typeof row.kr_release_base_fee === 'number' ? row.kr_release_base_fee : null,
    kr_storage_notice: typeof row.kr_storage_notice === 'string' ? row.kr_storage_notice : null,
    kr_inbound_note: typeof row.kr_inbound_note === 'string' ? row.kr_inbound_note : null,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : null,
  };
}

/** 배송대행 파트너 거래 조건 (구매 수수료율, 제휴 환급율, B2B 협의 메모). 관리자 전용 */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { data } = await createAdminClient().from('partner_terms').select(FIELDS).eq('id', 1).maybeSingle();
  return NextResponse.json(toTerms(data));
}

/** body: { purchase_fee_rate, purchase_rebate_rate, shipping_rebate_rate } (0~0.5 의 비율), rebate_active, b2b_note */
export async function PUT(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });

  const rate = (value: unknown): number | null => {
    const n = Math.round(Number(value) * 10000) / 10000;
    return Number.isFinite(n) && n >= 0 && n <= 0.5 ? n : null;
  };
  const purchaseFee = rate(body.purchase_fee_rate);
  const purchaseRebate = rate(body.purchase_rebate_rate);
  const shippingRebate = rate(body.shipping_rebate_rate);
  if (purchaseFee === null || purchaseRebate === null || shippingRebate === null) {
    return NextResponse.json({ error: '비율은 0%에서 50% 사이로 입력해주세요.' }, { status: 400 });
  }

  const note = (value: unknown, max: number): string | null =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
  const rawFee = body.kr_release_base_fee;
  const feeNumber = Math.round(Number(rawFee));
  const baseFee = rawFee === null || rawFee === undefined || rawFee === '' ? null : feeNumber;
  if (baseFee !== null && !(Number.isFinite(baseFee) && baseFee >= 0 && baseFee <= 10_000_000)) {
    return NextResponse.json({ error: '기본 출고비 금액이 올바르지 않습니다.' }, { status: 400 });
  }

  const { data, error } = await createAdminClient()
    .from('partner_terms')
    .upsert({
      id: 1,
      purchase_fee_rate: purchaseFee,
      purchase_rebate_rate: purchaseRebate,
      shipping_rebate_rate: shippingRebate,
      rebate_active: body.rebate_active === true,
      b2b_note: note(body.b2b_note, 2000),
      kr_release_base_fee: baseFee,
      kr_storage_notice: note(body.kr_storage_notice, 500),
      kr_inbound_note: note(body.kr_inbound_note, 1000),
      updated_at: new Date().toISOString(),
    })
    .select(FIELDS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(toTerms(data));
}
