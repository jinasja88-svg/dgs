import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import { SHIPPING_METHODS, isShippingMethod, isWarehouseAddress } from '@/lib/fulfillment';
import { getImportNotices, summarizeImportNotices } from '@/lib/sourcing/import-rules';
import { guessCustomsItem } from '@/lib/partner/customs-items';
import { buildPartnerOrderSheets, buildRocketOrderSheet } from '@/lib/partner/order-sheet';
import { buildXlsx } from '@/lib/xlsx-lite';
import type { BusinessInfo, ShippingAddress, SourcingOrderItem } from '@/types';

const MAX_ORDERS = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HEADERS = [
  '주문번호', '주문일', '배송방식', '수취인', '연락처', '우편번호', '주소', '상세주소',
  '사업자 상호', '사업자등록번호', '대표자',
  '상품명', '옵션', '수량', '단가(위안)', '금액(위안)', '상품 URL', '이미지 URL', '판매자', '통관 주의', '요청사항',
  '추정 통관품목 번호', '추정 통관품목명', 'HS 코드',
];

/** CSV 셀: 따옴표 이스케이프 + 엑셀 수식 주입 방지 (=, +, -, @ 로 시작하는 값) */
function cell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * 배송대행 파트너(동백인터내셔널)에게 보낼 주문서.
 * 파트너와 API 연동이 없어 파트너 사이트의 엑셀대량등록(구매대행)에 파일을 올린다.
 * body.format: 'rocket' = 로켓그로스 주문 1건의 로켓 엑셀대량등록 양식, 'partner'(기본) = 파트너 대량등록 양식 그대로인 .xlsx, 'csv' = 내부 확인용 CSV(통관 주의·추정 통관품목 포함, 내보냄 표시 안 함).
 * body.ids 가 없으면 아직 내보내지 않은 '결제 완료' 주문 전부. 내보낸 주문에는 exported_at 을 찍는다.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body?.ids)
    ? body.ids.filter((v: unknown): v is string => typeof v === 'string' && UUID.test(v)).slice(0, MAX_ORDERS)
    : [];

  const admin = createAdminClient();
  let query = admin
    .from('sourcing_orders')
    .select('id, order_number, created_at, status, items, shipping_address, business_info, shipping_method, cn_tracking_number, rocket_growth, stock_hold, stock_location, packing_reinforce, insurance_requested, request_note')
    .order('created_at', { ascending: true })
    .limit(MAX_ORDERS);
  query = ids.length ? query.in('id', ids) : query.eq('status', 'paid').is('exported_at', null);

  const { data: orders, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // 결제 전·취소 주문은 발주 대상이 아니다
  const exportable = (orders ?? []).filter((o) => o.status !== 'pending' && o.status !== 'cancelled');
  if (!exportable.length) {
    return NextResponse.json({ error: '내보낼 주문이 없습니다. (결제 완료 주문만 내보낼 수 있습니다)' }, { status: 404 });
  }

  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());

  // 로켓그로스 주문은 양식이 달라 주문 1건씩 따로 내보낸다 (body.format = 'rocket', ids 한 개)
  if (body?.format === 'rocket') {
    const order = exportable.find((o) => o.rocket_growth);
    if (!order || ids.length !== 1) {
      return NextResponse.json({ error: '로켓그로스 주문서는 로켓그로스 주문 한 건씩 내려받을 수 있습니다.' }, { status: 400 });
    }
    const file = buildXlsx(buildRocketOrderSheet({ ...order, items: (order.items ?? []) as SourcingOrderItem[] }));
    await admin.from('sourcing_orders').update({ exported_at: new Date().toISOString() }).eq('id', order.id);
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="ddalkkak-dongbag-rocket-${order.order_number}.xlsx"`,
        'X-Exported-Orders': '1',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (body?.format !== 'csv') {
    // 일반 양식에는 로켓그로스 주문을 넣지 않는다
    const general = exportable.filter((o) => !o.rocket_growth);
    if (!general.length) {
      return NextResponse.json({ error: '로켓그로스 주문은 주문 관리 창의 "로켓 주문서 내려받기"로 한 건씩 내려받아 주세요.' }, { status: 400 });
    }
    const file = buildXlsx(
      buildPartnerOrderSheets(general.map((o) => ({ ...o, items: (o.items ?? []) as SourcingOrderItem[] })))
    );
    await admin
      .from('sourcing_orders')
      .update({ exported_at: new Date().toISOString() })
      .in('id', general.map((o) => o.id));
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="ddalkkak-dongbag-${today}.xlsx"`,
        'X-Exported-Orders': String(general.length),
        'X-Skipped-Rocket-Orders': String(exportable.length - general.length),
        'Cache-Control': 'no-store',
      },
    });
  }

  const rows: string[] = [HEADERS.map(cell).join(',')];
  for (const order of exportable) {
    const address = (order.shipping_address ?? {}) as Partial<ShippingAddress>;
    const business = (order.business_info ?? {}) as Partial<BusinessInfo>;
    const method = isShippingMethod(order.shipping_method) ? SHIPPING_METHODS[order.shipping_method].label : '해운';
    const orderedAt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(order.created_at));
    for (const item of (order.items ?? []) as SourcingOrderItem[]) {
      const customs = guessCustomsItem(item.title || '');
      rows.push(
        [
          order.order_number,
          orderedAt,
          method,
          address.name,
          address.phone,
          address.postal_code,
          address.address,
          address.detail_address,
          business.company_name,
          business.registration_number,
          business.representative,
          item.title,
          item.sku_name,
          item.quantity,
          item.price_cny,
          Math.round(item.price_cny * item.quantity * 100) / 100,
          `https://detail.1688.com/offer/${item.product_id}.html`,
          item.image,
          item.seller_id || item.seller_name,
          [summarizeImportNotices(item.title || ''), isWarehouseAddress(address) ? '물류센터 주소: 정식 수입신고(사업자 통관) 필요' : ''].filter(Boolean).join(' / '),
          [
            order.packing_reinforce ? '포장 보강 신청' : getImportNotices({ title: item.title }).some((n) => n.id === 'fragile') ? '깨지기 쉬운 상품 (포장 보강 권장)' : '',
            order.insurance_requested ? '보험 가입 신청' : '',
            order.stock_hold ? (order.stock_location === 'kr' ? '한국 창고(군포) 보관 (국내 나눠 출고)' : '중국 물류센터 보관 (나눠 출고)') : '',
            order.request_note || '',
          ].filter(Boolean).join(' / '),
          customs?.code,
          customs?.name,
          customs?.hs,
        ]
          .map(cell)
          .join(',')
      );
    }
  }

  // BOM: 엑셀이 UTF-8 한글을 바로 읽도록
  return new NextResponse(`\uFEFF${rows.join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ddalkkak-orders-check-${today}.csv"`,
      'X-Exported-Orders': String(exportable.length),
      'Cache-Control': 'no-store',
    },
  });
}
