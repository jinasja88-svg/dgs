/**
 * 국내 배송비 정책 — 단일 출처.
 *
 * 조사 기준(2026): 우체국 소형 택배 최저 ~3,200원, CJ대한통운 표준 ~3,000원.
 * 본 서비스는 통관 후 국내 최종 배송 구간에 대해 기본 정액 + 도서산간 할증을 적용한다.
 * (해외 국제운송비/통관비는 별도 견적 단계에서 안내)
 */

export const DOMESTIC_SHIPPING_FEE = 3000; // 기본 (5kg 이하 표준 택배 기준)
export const REMOTE_AREA_SURCHARGE = 3000; // 제주 및 도서산간 추가

export interface ShippingAddressLike {
  postal_code?: string | null;
  address?: string | null;
}

/** 제주 우편번호(63000~63644) 대역 */
function isJejuPostal(pc: string): boolean {
  return /^63[0-6]/.test(pc);
}

/** 제주/도서산간 여부 — 우편번호 우선, 없으면 주소 텍스트로 보조 판정 */
export function isRemoteArea(address?: ShippingAddressLike | null): boolean {
  if (!address) return false;
  const pc = (address.postal_code || '').replace(/\D/g, '');
  if (pc && isJejuPostal(pc)) return true;
  const text = address.address || '';
  return /제주|울릉|독도|백령|연평|흑산|거문|추자/.test(text);
}

export function getRemoteAreaSurcharge(address?: ShippingAddressLike | null): number {
  return isRemoteArea(address) ? REMOTE_AREA_SURCHARGE : 0;
}

/** 배송지 기반 국내 배송비(기본 + 도서산간 할증) */
export function getDomesticShippingFee(address?: ShippingAddressLike | null): number {
  return DOMESTIC_SHIPPING_FEE + getRemoteAreaSurcharge(address);
}

export const SHIPPING_POLICY_LABELS = {
  base: '국내 기본 배송비 3,000원 (5kg 이하 표준 택배 기준)',
  remote: '제주 및 도서산간 지역 +3,000원',
  note: '국내 배송비는 부피·무게에 따라 달라질 수 있으며, 해외 통관·국제운송비는 견적 시 별도 안내됩니다.',
};

/** 매뉴얼/가이드 페이지용 배송비 표 데이터 */
export const SHIPPING_FEE_TABLE: { label: string; fee: string }[] = [
  { label: '국내 기본 (5kg 이하 표준 택배)', fee: '3,000원' },
  { label: '제주 / 도서산간 할증', fee: '+3,000원' },
  { label: '해외 국제운송 · 통관비', fee: '견적 시 별도 안내' },
];

/**
 * 배송대행 파트너(동백인터내셔널)의 "도서산간 추가운임 안내" (CJ대한통운, 착불 불가, 2025-03 게시 이미지 기준).
 * 위에서부터 먼저 맞는 규칙을 쓴다. 주문 때 고객에게 받는 할증(REMOTE_AREA_SURCHARGE)보다 많은 지역이 있어
 * 관리자 견적에서 차액을 더한다. 도로명 주소에는 리(里) 이름이 없어 놓칠 수 있다 — 참고용.
 */
const PARTNER_REMOTE_RULES: ReadonlyArray<readonly [RegExp, number]> = [
  [/제주.*우도면/, 6000],
  [/제주.*추자면/, 7000],
  [/서귀포.*대정읍.*(가파|마라)/, 6000],
  [/제주/, 3000],
  [/거제시.*둔덕면.*화도리/, 4000],
  [/고흥군.*도양읍.*(득량|시산|봉암리|상화도|하화도)/, 5000],
  [/고흥군.*(도화면.*지죽리|봉래면.*사양리)/, 5000],
  [/군산시.*옥도면/, 5000],
  [/당진시.*석문면.*난지도리/, 4000],
  [/당진시.*신평면.*(매산리|행담)/, 6000],
  [/목포시.*(달동|율도동)/, 6000],
  [/보령시.*오천면.*(고대도|녹도|호도|삽시도|외연도|원산도|장고도|효자도)/, 5000],
  [/보성군.*벌교읍.*장도리/, 4000],
  [/부안군.*위도면/, 5000],
  [/사천시.*(늑도동|마도동|신수동)/, 3000],
  [/서산시.*지곡면.*도성리/, 7000],
  // 신안군은 전체가 대상이지만 압해읍·증도면·지도읍은 일부 리만 해당
  [/신안군.*압해읍.*(가란리|고이리|매화리)/, 7000],
  [/신안군.*압해읍/, 0],
  [/신안군.*증도면.*병풍리/, 7000],
  [/신안군.*증도면/, 0],
  [/신안군.*지도읍.*(선도리|어의리)/, 7000],
  [/신안군.*지도읍/, 0],
  [/신안군/, 7000],
  [/여수시.*화정면.*백야/, 0],
  [/여수시.*(경호동|남면|삼산면|화정면)/, 8000],
  [/영광군.*낙월면/, 4000],
  [/완도군.*군외면.*(당인리|불목리|영풍리|황진리)/, 5000],
  [/완도군.*(노화읍|보길면|생일면|금당면|금일읍)/, 7000],
  [/완도군.*(소안면|청산면)/, 5000],
  [/인천.*강화군.*(삼산면|서도면)/, 4500],
  [/인천.*중구.*무의동/, 6000],
  [/옹진군.*영흥면/, 6000],
  [/진도군.*조도면/, 7000],
  [/태안군.*근흥면.*가의도리/, 5000],
  [/통영시.*(사량면|욕지면|한산면)/, 4000],
  [/통영시.*산양읍.*(곤리|연곡리|저림리|추도리)/, 4000],
  [/통영시.*용남면.*(어의리|지도리)/, 4000],
];

/** 파트너가 청구하는 도서산간 추가 운임 (해당 없으면 0) */
export function getPartnerRemoteFee(address?: (ShippingAddressLike & { detail_address?: string | null }) | null): number {
  if (!address) return 0;
  const text = `${address.address || ''} ${address.detail_address || ''}`.replace(/\s+/g, ' ');
  for (const [pattern, fee] of PARTNER_REMOTE_RULES) {
    if (pattern.test(text)) return fee;
  }
  const pc = (address.postal_code || '').replace(/\D/g, '');
  return pc && isJejuPostal(pc) ? 3000 : 0;
}

/** 견적에 더할 도서산간 차액: 파트너 청구액에서 주문 때 이미 받은 할증을 뺀 금액 */
export function getRemoteFeeShortfall(address?: (ShippingAddressLike & { detail_address?: string | null }) | null): number {
  return Math.max(0, getPartnerRemoteFee(address) - getRemoteAreaSurcharge(address));
}
