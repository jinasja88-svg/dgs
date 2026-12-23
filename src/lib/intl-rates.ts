/**
 * 국제운송비 요율표와 견적 계산.
 *
 * 요율은 배송대행 파트너(동백인터내셔널) 요금표를 옮긴 것이다 (회원 전용 "배송비용안내", 부가세 포함 금액):
 * 배송 방식별로 "이 무게(kg)까지 얼마" 구간을 쌓는다. 표가 비어 있으면 자동 계산은 하지 않는다.
 * 부피는 무게로 환산하지 않고, 파트너의 할증료 표(무게 구간·세 변의 합 구간)를 그대로 더한다.
 */

export interface IntlRate {
  method: 'sea' | 'air';
  max_weight_kg: number;
  fee_krw: number;
}

export interface Dimensions {
  width: number;
  depth: number;
  height: number;
}

/** 파트너 구매비용안내: 일반 구매대행은 구매 금액의 5% 를 배송비 견적에 더해 청구한다 (관리자 화면 전용 — 고객에게 노출하지 않는다) */
export const PARTNER_PURCHASE_FEE_RATE = 0.05;

/** 파트너 거래 조건 (partner_terms 테이블, 관리자가 정산 화면에서 고친다). 비율은 0.05 = 5% */
export interface PartnerTerms {
  purchase_fee_rate: number;
  /** 제휴 시 월 총 구매 비용 환급율 */
  purchase_rebate_rate: number;
  /** 제휴 시 월 총 배송 비용 환급율 */
  shipping_rebate_rate: number;
  rebate_active: boolean;
  /** B2B 협력 단가·대량/정기 물량 조건 메모 */
  b2b_note: string | null;
  /** 한국 창고(군포) 보관: 국내 출고 1건 기본 출고비(원), 고객 안내 문구, 입고 처리 메모 */
  kr_release_base_fee: number | null;
  kr_storage_notice: string | null;
  kr_inbound_note: string | null;
  updated_at: string | null;
}

/** 동백 답변서(2026-12) 기준 기본값 */
export const DEFAULT_PARTNER_TERMS: PartnerTerms = {
  purchase_fee_rate: PARTNER_PURCHASE_FEE_RATE,
  purchase_rebate_rate: 0.02,
  shipping_rebate_rate: 0.04,
  rebate_active: false,
  b2b_note: null,
  kr_release_base_fee: null,
  kr_storage_notice: null,
  kr_inbound_note: null,
  updated_at: null,
};

/** 파트너 통관수수료 안내: 사업자통관 수수료 (전자상거래 물류 기준, LCL 은 33,000원). 모든 주문이 사업자 통관이다 */
export const BUSINESS_CUSTOMS_FEE = 22000;

type Band = readonly [limit: number, fee: number];

/** 해운 무게 할증: "초과 ~ 이하" 구간. [이 무게 이하, 추가 금액] — 4kg 이하는 없음, 25kg 초과는 표 밖 */
const SEA_WEIGHT_SURCHARGE: readonly Band[] = [[4, 0], [5, 500], [10, 1000], [15, 2400], [20, 3000], [25, 10000]];

/** 해운·항공 공통 부피 할증: 세 변의 합(cm) "초과 ~ 이하" 구간 — 80cm 이하는 없음, 230cm 초과는 표 밖 */
const SIZE_SURCHARGE: readonly Band[] = [[80, 0], [100, 500], [120, 1000], [140, 2400], [160, 3000], [190, 12000], [230, 16000]];

/** 항공 무게 할증: 배송비용안내 표는 "이상 ~ 미만", CJ 할증료 안내 이미지는 "초과 ~ 이하"로 적혀 있어 정수 kg 에서만 다르다. 높은 쪽(이상 ~ 미만)을 쓴다. [이 무게 미만, 추가 금액] — 2kg 미만은 없음, 100kg 이상은 표 밖 */
const AIR_WEIGHT_SURCHARGE: readonly Band[] = (() => {
  const bands: Band[] = [[2, 0]];
  for (let kg = 3; kg <= 15; kg++) bands.push([kg, (kg - 2) * 500]); // 2~3kg 500 … 14~15kg 6,500
  bands.push([19, 7000]);
  for (let kg = 21; kg <= 35; kg += 2) bands.push([kg, 9000 + (kg - 21) * 1000]); // 19~21kg 9,000 … 33~35kg 23,000
  for (let kg = 40; kg <= 100; kg += 5) bands.push([kg, 25000 + ((kg - 40) / 5) * 2000]); // 35~40kg 25,000 … 95~100kg 49,000
  return bands;
})();

/** 표를 벗어나면 null (파트너 표: "표기된 무게·사이즈 이상은 할증료가 발생하지 않습니다" — 화물 택배 착불 대상) */
function lookup(bands: readonly Band[], value: number, inclusive: boolean): number | null {
  for (const [limit, fee] of bands) {
    if (inclusive ? value <= limit : value < limit) return fee;
  }
  return null;
}

export interface QuoteResult {
  /** 요율표 기본 운송비. 표를 벗어나면 null */
  baseFee: number | null;
  /** 무게 할증 (없으면 0) */
  weightSurcharge: number;
  /** 부피(세 변의 합) 할증 (크기를 넣지 않았거나 없으면 0) */
  sizeSurcharge: number;
  /** 세 변의 합 (cm). 크기를 넣지 않았으면 null */
  sideSum: number | null;
  /** 무게나 크기가 할증료 표를 벗어남 — 경동·대신 화물 택배(착불) 대상일 수 있다 */
  oversize: boolean;
  /** 사업자통관 수수료 */
  customsFee: number;
  /** 기본 운송비 + 할증 + 통관 수수료. 요율표를 벗어나면 null */
  fee: number | null;
}

export function calcSurcharges(method: 'sea' | 'air', actualKg: number, dims?: Dimensions | null): Pick<QuoteResult, 'weightSurcharge' | 'sizeSurcharge' | 'sideSum' | 'oversize'> {
  const weight = method === 'air' ? lookup(AIR_WEIGHT_SURCHARGE, actualKg, false) : lookup(SEA_WEIGHT_SURCHARGE, actualKg, true);
  const hasDims = !!dims && dims.width > 0 && dims.depth > 0 && dims.height > 0;
  const sideSum = hasDims ? Math.round((dims.width + dims.depth + dims.height) * 10) / 10 : null;
  const size = sideSum === null ? 0 : lookup(SIZE_SURCHARGE, sideSum, true);
  return {
    weightSurcharge: weight ?? 0,
    sizeSurcharge: size ?? 0,
    sideSum,
    oversize: weight === null || size === null,
  };
}

export function quoteIntlShipping(rates: IntlRate[], method: 'sea' | 'air', actualKg: number, dims?: Dimensions | null): QuoteResult | null {
  if (!(actualKg > 0)) return null;
  const tiers = rates.filter((r) => r.method === method).sort((a, b) => a.max_weight_kg - b.max_weight_kg);
  const tier = tiers.find((t) => actualKg <= t.max_weight_kg);
  const surcharges = calcSurcharges(method, actualKg, dims);
  const baseFee = tier ? tier.fee_krw : null;
  return {
    ...surcharges,
    baseFee,
    customsFee: BUSINESS_CUSTOMS_FEE,
    fee: baseFee === null ? null : baseFee + surcharges.weightSurcharge + surcharges.sizeSurcharge + BUSINESS_CUSTOMS_FEE,
  };
}

/**
 * LCL(대량 화물) 견적 — 파트너 "LCL비용안내" 기준.
 * 0.5CBM 까지와 1CBM 까지는 정액, 1CBM 을 넘으면 CBM × 1CBM 비용. 출항 요일에 따라 단가가 달라 높은 쪽(화·목)을 쓴다.
 * 표 금액은 부가세 별도라 10% 를 더한다. 중국 내 비용: 서류 20,000원 + 부두 픽업 5CBM 당 18,000원.
 * 국내 구간 화물 운임(착불)과 관·부가세는 들어 있지 않다.
 */
export const LCL_RATE = { halfCbm: 52000, perCbm: 104000, document: 20000, pickupPer5Cbm: 18000, customs: 33000, vat: 0.1 } as const;

export interface LclQuote {
  cbm: number;
  freight: number;
  chinaCosts: number;
  customsFee: number;
  fee: number;
}

export function quoteLcl(dims?: Dimensions | null): LclQuote | null {
  if (!dims || !(dims.width > 0 && dims.depth > 0 && dims.height > 0)) return null;
  const cbm = Math.round(((dims.width * dims.depth * dims.height) / 1_000_000) * 1000) / 1000;
  if (!(cbm > 0)) return null;
  const base = cbm <= 0.5 ? LCL_RATE.halfCbm : cbm <= 1 ? LCL_RATE.perCbm : cbm * LCL_RATE.perCbm;
  const withVat = (n: number) => Math.round((n * (1 + LCL_RATE.vat)) / 10) * 10;
  const freight = withVat(base);
  const chinaCosts = withVat(LCL_RATE.document + Math.ceil(cbm / 5) * LCL_RATE.pickupPer5Cbm);
  return { cbm, freight, chinaCosts, customsFee: LCL_RATE.customs, fee: freight + chinaCosts + LCL_RATE.customs };
}

/** "0.5, 6500" 같은 줄들을 요율 구간으로 읽는다. 읽지 못한 줄 번호를 함께 돌려준다 */
export function parseRateLines(text: string, method: 'sea' | 'air'): { rates: IntlRate[]; badLines: number[] } {
  const rates: IntlRate[] = [];
  const badLines: number[] = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    // 첫 숫자가 무게, 나머지가 금액 ("1 7,500", "1kg: 7,500원" 모두 허용)
    const match = line.match(/^([\d.]+)\s*(?:kg)?\s*[\s,:\t~-]+\s*(.+)$/i);
    const kg = match ? Number(match[1]) : NaN;
    const fee = match ? Number(match[2].replace(/[^\d]/g, '')) : NaN;
    if (match && match[2].replace(/[^\d]/g, '') && kg > 0 && kg < 100000 && fee >= 0 && fee <= 100_000_000) {
      rates.push({ method, max_weight_kg: kg, fee_krw: Math.round(fee) });
    } else {
      badLines.push(index + 1);
    }
  });
  return { rates, badLines };
}

export function formatRateLines(rates: IntlRate[], method: 'sea' | 'air'): string {
  return rates
    .filter((r) => r.method === method)
    .sort((a, b) => a.max_weight_kg - b.max_weight_kg)
    .map((r) => `${r.max_weight_kg}, ${r.fee_krw}`)
    .join('\n');
}
