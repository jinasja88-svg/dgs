import { isShippingMethod } from '@/lib/fulfillment';
import { getImportNotices } from '@/lib/sourcing/import-rules';
import { guessCustomsItem } from '@/lib/partner/customs-items';
import type { XlsxCell, XlsxSheet } from '@/lib/xlsx-lite';
import type { BusinessInfo, ShippingAddress, SourcingOrderItem } from '@/types';

/**
 * 동백인터내셔널 "엑셀대량등록 > 엑셀업로드 기본양식" (BulkExcelSample_20250602.xlsx, 2025-06-04 개정)과
 * 같은 열 순서·같은 머리글로 주문서를 만든다. 파트너 사이트 구매대행 > 엑셀대량등록에 그대로 올린다.
 * 2026-12-23 에 테스트 파일을 올려 파트너 등록 화면(BulkExcel_W1)이 28개 열을 모두 제자리에 읽는 것을 확인했다.
 * 그 화면의 필수 항목: 묶음번호·운송방식·결제방식·수취인·휴대폰·우편번호·주소·통관구분·통관/사업자번호·통관품목 번호·상품명·색상·사이즈·수량·합계·이미지 URL·상품 URL.
 * 올리는 파일은 시트 한 장만 둔다 (확인용 정보는 내부용 CSV 에 있다).
 * 양식이 바뀌면 PARTNER_SHEET_HEADERS 와 아래 열 순서를 함께 고친다.
 */
export const PARTNER_SHEET_HEADERS = [
  '묶음번호',
  '운송방법\n( 항공 = 1, 해운 = 2, LCL = 5 )',
  '예치금 자동결제\n( 자동결제 = 1, 수동결제 = 2 )',
  '수취인(한글)',
  '휴대폰 번호',
  '우편번호',
  '수취인 주소',
  '통관구분\n( 개인 = 1, 사업자 = 2 )',
  '개인통관번호 또는 사업자번호',
  '센터 요청사항',
  '국내택배 요청사항',
  '통관품목 번호',
  '쇼핑몰 URL',
  '쇼핑몰 오더번호',
  '상품명',
  '브랜드',
  '색상',
  '사이즈',
  '수량',
  '합계',
  '이미지 URL',
  '상품URL',
  '트래킹번호\n(중국 운송장번호)',
  '재고번호',
  '간이통관\n(본인체크)\nY/N',
  '부가서비스',
  '안심케어가입\n(가입내용확인 필수)\n(가입: Y, 미가입시 공란)',
  '가입내용확인\n(확인: Y)\n공란시 안심케어가입 불가',
] as const;

/** 파트너 "부가서비스 다운" 목록의 번호 */
const SERVICE = {
  basicInspection: 2, // 기본검수 (무료, 입고 사진)
  outerAirCap: 35, // 외부에어캡포장 (실비)
  fragileSticker: 70, // 취급주의 스티커 (개당 100원)
} as const;

export interface PartnerSheetOrder {
  order_number: string;
  items: SourcingOrderItem[] | null;
  shipping_address: unknown;
  business_info: unknown;
  shipping_method: string | null;
  cn_tracking_number?: string | null;
  packing_reinforce?: boolean | null;
  insurance_requested?: boolean | null;
  request_note?: string | null;
}

export function buildPartnerOrderSheets(orders: PartnerSheetOrder[]): XlsxSheet[] {
  const rows: XlsxCell[][] = [[...PARTNER_SHEET_HEADERS]];

  orders.forEach((order, index) => {
    const bundle = index + 1;
    const address = (order.shipping_address ?? {}) as Partial<ShippingAddress>;
    const business = (order.business_info ?? {}) as Partial<BusinessInfo>;
    const registration = (business.registration_number || '').trim();
    // 운송방법 코드: 항공 1, 해운 2, LCL 5
    const method = !isShippingMethod(order.shipping_method) ? 2 : order.shipping_method === 'air' ? 1 : order.shipping_method === 'lcl' ? 5 : 2;
    const fullAddress = [address.address, address.detail_address].filter(Boolean).join(', ');
    const services: number[] = [SERVICE.basicInspection];
    if (order.packing_reinforce) services.push(SERVICE.outerAirCap, SERVICE.fragileSticker);

    for (const item of order.items ?? []) {
      const fragile = getImportNotices({ title: item.title }).some((n) => n.id === 'fragile');
      const customs = guessCustomsItem(item.title || '');
      const centerNote = [
        order.packing_reinforce ? '포장 보강 요청' : fragile ? '깨지기 쉬운 상품' : '',
        order.request_note || '',
      ].filter(Boolean).join(' / ');
      rows.push([
        bundle,
        method,
        2, // 수동결제: 무게 측정 뒤 고객에게 견적을 받고 결제한다
        // 사업자 통관은 수취인란에 상호가 있어야 한다 (파트너 통관수수료 안내)
        registration && business.company_name ? business.company_name : address.name,
        address.phone,
        address.postal_code,
        fullAddress,
        registration ? 2 : 1,
        registration,
        centerNote,
        registration && business.company_name && address.name ? `받는 분: ${address.name}` : '',
        customs?.code,
        'www.1688.com',
        order.order_number,
        item.title,
        '',
        // 색상·사이즈는 파트너 등록 화면의 필수 항목이라 비워 두지 않는다 (옵션명은 색상 칸에 통째로)
        item.sku_name || '단일 옵션',
        'FREE',
        item.quantity,
        Math.round(item.price_cny * item.quantity * 100) / 100,
        // 이미지 URL 도 필수 항목
        item.image || `https://detail.1688.com/offer/${item.product_id}.html`,
        `https://detail.1688.com/offer/${item.product_id}.html`,
        order.cn_tracking_number,
        '',
        'N',
        services.join(','),
        order.insurance_requested ? 'Y' : '',
        '', // 가입내용확인: 파트너 약관을 읽고 관리자가 직접 Y 를 넣는다
      ]);
    }
  });

  return [
    { name: '신청', rows, widths: [9, 12, 12, 12, 15, 9, 40, 10, 18, 28, 20, 10, 16, 20, 40, 8, 24, 8, 7, 10, 30, 40, 18, 9, 9, 12, 12, 12] },
  ];
}
