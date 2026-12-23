import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase-admin';

/**
 * 한국 창고(군포) 보관 안내 문구 — 고객에게 보여 주려고 관리자가 적어 둔 것만 돌려준다.
 * 수수료율·환급율 같은 파트너 조건은 내보내지 않는다.
 */
export async function GET() {
  const { data } = await createAdminClient().from('partner_terms').select('kr_storage_notice').eq('id', 1).maybeSingle();
  return NextResponse.json(
    { kr_storage_notice: data?.kr_storage_notice || null },
    { headers: { 'Cache-Control': 'public, max-age=300' } }
  );
}
