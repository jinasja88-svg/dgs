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
  toStock: 105, // 입고후 재고전환 (보관 후 나눠 출고)
} as const;

export interface PartnerSheetOrder {
  rocket_growth?: boolean | null;
  /** 물류센터 보관 후 나눠 받기 */
  stock_hold?: boolean | null;
  stock_location?: string | null;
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
    // 중국 물류센터 보관만 재고 전환(105). 한국 창고 보관은 정상 출고해 통관 뒤 군포 창고에 넣는다
    if (order.stock_hold && order.stock_location !== 'kr') services.push(SERVICE.toStock);

    for (const item of order.items ?? []) {
      const fragile = getImportNotices({ title: item.title }).some((n) => n.id === 'fragile');
      const customs = guessCustomsItem(item.title || '');
      const centerNote = [
        order.stock_hold ? (order.stock_location === 'kr' ? '통관 후 군포 3PL 창고 입고·보관 (국내 나눠 출고)' : '입고 후 재고로 보관 (나눠 출고)') : '',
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

/**
 * 동백 "로켓 엑셀대량등록" 양식 (BulkExcelRocketSample_20250311.xlsx). 파일 하나가 주문서 1건이라 주문마다 따로 만든다.
 * 수취인 정보는 첫 줄에만 적고, 운송방식(로켓-해운/항공/LCL)은 올릴 때 화면에서 고른다.
 * 상품 바코드 파일·물류부착서류·박스동봉서류는 파일에 넣을 수 없어 등록 화면에서 첨부한다.
 */
export const ROCKET_SHEET_HEADERS = [
  '예치금 자동결제\n( 자동결제 = 1, 수동결제 = 2 )',
  '상호명(한글)',
  '상호명(영문)',
  '휴대폰 번호',
  '우편번호',
  '수취인 주소',
  '사업자번호',
  '센터 요청사항',
  '부가서비스',
  '통관품목 번호',
  '상품명',
  '색상',
  '사이즈',
  '수량',
  '합계',
  '이미지 URL',
  '상품 URL',
  '트래킹번호\n(중국 운송장번호)',
  '라벨정보\n사용 시 "1" 기재',
  '라벨상품명(한글)',
  '바코드번호',
  '소재',
  '원산지표기\n사용 시 "1" 기재\n바코드 출력시 MADE IN CHINA 포함',
  '14세이상표기\n사용 시 "1" 기재\n바코드 출력시14세이상 표기',
] as const;

/** 로켓 주문서의 부가서비스: 기본검수(2) · 사업자통관(7) · 라벨부착 소(73) */
const ROCKET_SERVICES = [SERVICE.basicInspection, 7, 73];

export function buildRocketOrderSheet(order: PartnerSheetOrder): XlsxSheet[] {
  const address = (order.shipping_address ?? {}) as Partial<ShippingAddress>;
  const business = (order.business_info ?? {}) as Partial<BusinessInfo>;
  const services = [...ROCKET_SERVICES];
  if (order.packing_reinforce) services.push(SERVICE.outerAirCap, SERVICE.fragileSticker);
  const rows: XlsxCell[][] = [[...ROCKET_SHEET_HEADERS]];
  (order.items ?? []).forEach((item, index) => {
    const first = index === 0;
    const customs = guessCustomsItem(item.title || '');
    rows.push([
      first ? 2 : '',
      first ? business.company_name || address.name : '',
      '', // 상호명(영문): 받지 않는다 — 올리기 전에 직접 적는다
      first ? address.phone : '',
      first ? address.postal_code : '',
      first ? [address.address, address.detail_address].filter(Boolean).join(', ') : '',
      first ? (business.registration_number || '').replace(/\D/g, '') : '',
      first ? [`주문번호 ${order.order_number}`, order.request_note || ''].filter(Boolean).join(' / ') : '',
      first ? services.join(',') : '',
      customs?.code,
      item.title,
      item.sku_name || '단일 옵션',
      'FREE',
      item.quantity,
      Math.round(item.price_cny * item.quantity * 100) / 100,
      item.image || `https://detail.1688.com/offer/${item.product_id}.html`,
      `https://detail.1688.com/offer/${item.product_id}.html`,
      first ? order.cn_tracking_number : '',
      item.rocket_barcode ? 1 : '',
      item.rocket_label_name || item.title,
      item.rocket_barcode,
      '',
      1,
      '',
    ]);
  });
  return [{ name: '신청', rows, widths: [12, 16, 16, 15, 9, 40, 14, 28, 12, 10, 40, 20, 8, 7, 10, 30, 40, 18, 9, 36, 18, 8, 10, 10] }];
}

/**
 * 동백 "재고 출고신청" 엑셀 양식 (StockDeliveryUpload_20250826.xlsx, 17개 열).
 * 보관 주문의 출고 신청 1건 = 묶음번호 1개, 상품(재고번호)마다 한 줄.
 * 재고번호는 파트너 재고 등록 뒤에 나오는 번호(S…)로, 관리자가 주문 창에서 상품마다 적어 둔다.
 */
export const RELEASE_SHEET_HEADERS = [
  '묶음번호',
  '예치금 자동결제\n( 자동결제 = 1, 수동결제 = 2 )',
  '수취인(한글)',
  '휴대폰 번호',
  '우편번호',
  '수취인 주소',
  '수취인 상세주소',
  '통관구분(개인:1 사업자:2)',
  '통관고유부호',
  '센터 요청사항',
  '배송요청사항',
  '재고번호',
  '수량',
  '간이통관\n(본인체크)\nY/N',
  '부가서비스',
  '안심케어가입\n(가입내용확인 필수)\n(가입: Y, 미가입시 공란)',
  '가입내용확인\n(확인: Y)\n공란시 안심케어가입 불가',
] as const;

export interface ReleaseSheetEntry {
  order_number: string;
  release_no: number;
  note?: string | null;
  shipping_address: unknown;
  business_info: unknown;
  /** 출고 줄: 재고번호와 수량 */
  lines: { stock_no: string; quantity: number }[];
}

export function buildReleaseSheet(entries: ReleaseSheetEntry[]): XlsxSheet[] {
  const rows: XlsxCell[][] = [[...RELEASE_SHEET_HEADERS]];
  entries.forEach((entry, index) => {
    const address = (entry.shipping_address ?? {}) as Partial<ShippingAddress>;
    const business = (entry.business_info ?? {}) as Partial<BusinessInfo>;
    const registration = (business.registration_number || '').trim();
    for (const line of entry.lines) {
      rows.push([
        index + 1,
        2, // 수동결제
        registration && business.company_name ? business.company_name : address.name,
        address.phone,
        address.postal_code,
        address.address,
        address.detail_address,
        registration ? 2 : 1,
        registration,
        [`주문번호 ${entry.order_number} · ${entry.release_no}차 출고`, entry.note || ''].filter(Boolean).join(' / '),
        registration && business.company_name && address.name ? `받는 분: ${address.name}` : '',
        line.stock_no,
        line.quantity,
        'N',
        '',
        '',
        '',
      ]);
    }
  });
  return [{ name: 'Sheet1', rows, widths: [9, 12, 14, 15, 9, 36, 20, 10, 18, 36, 20, 12, 7, 9, 12, 12, 12] }];
}

/**
 * 한국 창고(군포 3PL) 보관분의 국내 출고 요청서. 파트너 사이트에 올리는 양식이 없어 카카오톡·이메일로 보낸다
 * (파트너 답변: 엑셀 파일·카카오톡·이메일 주문서 가능). 출고 신청 1건의 상품마다 한 줄.
 */
export const DOMESTIC_RELEASE_HEADERS = [
  '주문번호', '출고 차수', '화주(상호)', '상품명', '옵션', '수량', '수취인', '휴대폰 번호', '우편번호', '주소', '상세주소', '요청사항',
] as const;

export interface DomesticReleaseEntry {
  order_number: string;
  release_no: number;
  note?: string | null;
  shipping_address: unknown;
  business_info: unknown;
  lines: { title: string; sku_name?: string; quantity: number }[];
}

export function buildDomesticReleaseSheet(entries: DomesticReleaseEntry[]): XlsxSheet[] {
  const rows: XlsxCell[][] = [[...DOMESTIC_RELEASE_HEADERS]];
  for (const entry of entries) {
    const address = (entry.shipping_address ?? {}) as Partial<ShippingAddress>;
    const business = (entry.business_info ?? {}) as Partial<BusinessInfo>;
    for (const line of entry.lines) {
      rows.push([
        entry.order_number,
        entry.release_no,
        business.company_name,
        line.title,
        line.sku_name,
        line.quantity,
        address.name,
        address.phone,
        address.postal_code,
        address.address,
        address.detail_address,
        entry.note,
      ]);
    }
  }
  return [{ name: '출고요청', rows, widths: [22, 8, 16, 40, 20, 7, 12, 15, 9, 36, 20, 30] }];
}
