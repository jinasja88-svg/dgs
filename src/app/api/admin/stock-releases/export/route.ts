import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import { buildDomesticReleaseSheet, buildReleaseSheet, type DomesticReleaseEntry, type ReleaseSheetEntry } from '@/lib/partner/order-sheet';
import { buildXlsx } from '@/lib/xlsx-lite';
import type { StockReleaseItem } from '@/lib/stock-release';
import type { SourcingOrderItem } from '@/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 파트너 "재고 출고신청" 엑셀. body.ids 가 없으면 운송비가 결제되고 아직 내보내지 않은 출고 신청 전부.
 * 상품에 재고번호가 없으면 만들지 않는다 (파트너 화면이 재고번호로 상품을 찾는다).
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body?.ids)
    ? body.ids.filter((v: unknown): v is string => typeof v === 'string' && UUID.test(v)).slice(0, 200)
    : [];

  const admin = createAdminClient();
  let query = admin
    .from('stock_releases')
    .select('id, release_no, items, shipping_address, note, status, sourcing_orders(order_number, items, business_info, stock_location)')
    .order('created_at', { ascending: true })
    .limit(200);
  query = ids.length ? query.in('id', ids).in('status', ['paid', 'shipped']) : query.eq('status', 'paid').is('exported_at', null);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) {
    return NextResponse.json({ error: '내보낼 출고 신청이 없습니다. (운송비가 결제된 신청만 내보낼 수 있습니다)' }, { status: 404 });
  }

  const entries: ReleaseSheetEntry[] = [];
  // 한국 창고(군포) 보관분은 파트너 양식이 없어 국내 출고 요청서로 따로 만든다. 한 파일에 두 가지를 섞지 않는다.
  const domestic: DomesticReleaseEntry[] = [];
  const exportedIds: string[] = [];
  const wantDomestic = (data[0].sourcing_orders as unknown as { stock_location?: string } | null)?.stock_location === 'kr';
  for (const release of data) {
    const order = release.sourcing_orders as unknown as { order_number: string; items: SourcingOrderItem[] | null; business_info: unknown; stock_location?: string } | null;
    if (!order) continue;
    if ((order.stock_location === 'kr') !== wantDomestic) continue;
    exportedIds.push(release.id);
    if (wantDomestic) {
      domestic.push({
        order_number: order.order_number,
        release_no: release.release_no,
        note: release.note,
        shipping_address: release.shipping_address,
        business_info: order.business_info,
        lines: ((release.items ?? []) as unknown as StockReleaseItem[]).map((line) => ({
          title: order.items?.[line.index]?.title || '',
          sku_name: order.items?.[line.index]?.sku_name,
          quantity: line.quantity,
        })),
      });
      continue;
    }
    const lines: ReleaseSheetEntry['lines'] = [];
    for (const line of (release.items ?? []) as unknown as StockReleaseItem[]) {
      const item = order.items?.[line.index];
      const stockNo = (item?.stock_no || '').trim();
      if (!stockNo) {
        return NextResponse.json(
          { error: `주문 ${order.order_number}의 상품에 재고번호가 없습니다. 주문 창에서 재고번호를 먼저 저장해 주세요.` },
          { status: 400 }
        );
      }
      lines.push({ stock_no: stockNo, quantity: line.quantity });
    }
    entries.push({
      order_number: order.order_number,
      release_no: release.release_no,
      note: release.note,
      shipping_address: release.shipping_address,
      business_info: order.business_info,
      lines,
    });
  }

  const file = buildXlsx(wantDomestic ? buildDomesticReleaseSheet(domestic) : buildReleaseSheet(entries));
  await admin.from('stock_releases').update({ exported_at: new Date().toISOString() }).in('id', exportedIds);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="ddalkkak-dongbag-${wantDomestic ? 'domestic' : 'stock'}-release-${today}.xlsx"`,
      'X-Exported-Releases': String(exportedIds.length),
      'X-Skipped-Releases': String(data.length - exportedIds.length),
      'X-Release-Kind': wantDomestic ? 'domestic' : 'stock',
      'Cache-Control': 'no-store',
    },
  });
}
