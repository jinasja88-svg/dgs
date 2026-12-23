import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase-admin';

/** 이 건수 이상 배송 완료된 공급자만 실적을 공개한다 (한두 건으로 '검증'이라 부르지 않는다) */
const MIN_DELIVERED = 3;

/**
 * 공급자(1688 판매자)의 딸깍소싱 실제 주문 실적.
 * 주문 항목에 기록된 판매자명(seller_id)과 물류센터 검수 결과로 집계한다 (get_seller_stats RPC, service role).
 * 개인 정보는 없고 건수만 돌려준다. 실적이 기준에 못 미치면 verified: false.
 */
export async function GET(request: NextRequest) {
  const seller = (request.nextUrl.searchParams.get('seller') || '').trim().slice(0, 200);
  if (!seller) return NextResponse.json({ verified: false });

  try {
    const { data, error } = await createAdminClient().rpc('get_seller_stats', { p_seller_id: seller });
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as
      | { delivered_orders: number; inspected_orders: number; issue_orders: number }
      | undefined;
    const delivered = Number(row?.delivered_orders ?? 0);
    const inspected = Number(row?.inspected_orders ?? 0);
    const issues = Number(row?.issue_orders ?? 0);
    return NextResponse.json(
      delivered >= MIN_DELIVERED
        ? { verified: true, delivered_orders: delivered, inspected_orders: inspected, issue_orders: issues }
        : { verified: false },
      { headers: { 'Cache-Control': 'private, max-age=600' } }
    );
  } catch (err) {
    console.error('[seller-stats]', err);
    return NextResponse.json({ verified: false });
  }
}
