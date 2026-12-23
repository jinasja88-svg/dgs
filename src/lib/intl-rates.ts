/**
 * 국제운송비 요율표와 견적 계산.
 *
 * 요율은 배송대행 파트너의 요금표(회원 전용 페이지)를 관리자가 그대로 옮겨 적은 것이다:
 * 배송 방식별로 "이 무게(kg)까지 얼마" 구간을 쌓는다. 표가 비어 있으면 자동 계산은 하지 않는다.
 */

export interface IntlRate {
  method: 'sea' | 'air';
  max_weight_kg: number;
  fee_krw: number;
}

/** 부피 무게 = 가로×세로×높이(cm) ÷ 6000 (국제 운송의 일반 기준. 파트너 기준이 다르면 이 값을 고친다) */
export const VOLUME_DIVISOR = 6000;

export interface Dimensions {
  width: number;
  depth: number;
  height: number;
}

export interface QuoteResult {
  /** 요금을 매기는 무게 (실제 무게와 부피 무게 중 큰 쪽) */
  chargeableKg: number;
  volumeKg: number | null;
  /** 부피 할증이 붙었는지 */
  volumeApplied: boolean;
  /** 요율표에서 찾은 금액. 표를 벗어나면 null */
  fee: number | null;
}

/** 파트너 기준: 4kg 미만이고 세 변의 합이 80cm 이내면 부피 무게를 적용하지 않는다 */
export function calcChargeableWeight(actualKg: number, dims?: Dimensions | null): Pick<QuoteResult, 'chargeableKg' | 'volumeKg' | 'volumeApplied'> {
  if (!dims || !(dims.width > 0 && dims.depth > 0 && dims.height > 0)) {
    return { chargeableKg: actualKg, volumeKg: null, volumeApplied: false };
  }
  const volumeKg = Math.round(((dims.width * dims.depth * dims.height) / VOLUME_DIVISOR) * 100) / 100;
  const exempt = actualKg < 4 && dims.width + dims.depth + dims.height <= 80;
  const volumeApplied = !exempt && volumeKg > actualKg;
  return { chargeableKg: volumeApplied ? volumeKg : actualKg, volumeKg, volumeApplied };
}

export function quoteIntlShipping(rates: IntlRate[], method: 'sea' | 'air', actualKg: number, dims?: Dimensions | null): QuoteResult | null {
  if (!(actualKg > 0)) return null;
  const weight = calcChargeableWeight(actualKg, dims);
  const tiers = rates.filter((r) => r.method === method).sort((a, b) => a.max_weight_kg - b.max_weight_kg);
  const tier = tiers.find((t) => weight.chargeableKg <= t.max_weight_kg);
  return { ...weight, fee: tier ? tier.fee_krw : null };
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
