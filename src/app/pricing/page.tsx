import { Check } from 'lucide-react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { SHIPPING_FEE_TABLE, SHIPPING_POLICY_LABELS } from '@/lib/shipping';

export const metadata: Metadata = { title: '요금 안내' };

// 화면 정책(src/lib/sourcing/pricing.ts): 수수료율·마진은 노출하지 않고, 구매대행 비용이 포함된 상품 단가로만 안내한다.
// 결제는 두 번: 주문 시 상품 금액 + 국내 배송비, 입고 후 국제운송·통관비 견적 (src/lib/fulfillment.ts).
const features = [
  '1688 상품 검색 및 구매대행',
  '실시간 CNY-KRW 환율 적용',
  '주문 상태 실시간 확인',
  '전담 고객 지원',
  '중국 현지 검수',
  '국제운송비는 입고 후 실측 견적',
  '국내 배송 추적',
];

const steps = [
  { label: '상품 금액', desc: '상품 페이지에 표시된 원화 단가 × 수량. 실시간 환율과 구매대행 비용이 이미 포함된 가격입니다.' },
  { label: '국내 배송비', desc: '통관 후 국내 택배 구간의 배송비입니다. 주문할 때 상품 금액과 함께 결제합니다.' },
  { label: '국제운송 · 통관비', desc: '상품이 중국 물류센터에 입고되어 무게·부피가 확인되면 주문 내역에 견적을 올려 드립니다. 결제하시면 한국으로 출고됩니다.' },
  { label: '관세·부가세', desc: '물품가가 미화 150달러를 넘으면 통관 단계에서 별도로 부과될 수 있습니다.' },
];

export default function PricingPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16">
      <div className="text-center mb-10 sm:mb-14">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-text-primary mb-3">
          요금 안내
        </h1>
        <p className="text-base sm:text-lg text-text-secondary break-keep">
          상품은 보이는 단가 그대로, 운송비는 실제 무게로 견적합니다
        </p>
      </div>

      <div className="max-w-lg mx-auto bg-white border border-border rounded-[var(--radius-lg)] overflow-hidden">
        <div className="px-6 sm:px-8 pt-8 pb-6 text-center border-b border-border-light">
          <p className="text-sm font-semibold text-primary-active mb-2">소싱 구매대행</p>
          <h2 className="text-xl sm:text-2xl font-bold text-text-primary mb-2 break-keep">
            상품 금액은 표시 단가 그대로
          </h2>
          <p className="text-sm text-text-tertiary leading-relaxed break-keep">
            상품 페이지와 장바구니의 원화 가격은 실시간 환율과 구매대행 비용이 반영된 상품 단가입니다. 국제운송비와 통관비는 입고 후 견적으로 따로 안내합니다.
          </p>
        </div>
        <div className="px-6 sm:px-8 py-6 sm:py-8">
          <ul className="space-y-3 mb-8">
            {features.map((feature) => (
              <li key={feature} className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-primary-5 flex items-center justify-center flex-shrink-0">
                  <Check className="w-3 h-3 text-primary" aria-hidden="true" />
                </span>
                <span className="text-sm text-text-secondary">{feature}</span>
              </li>
            ))}
          </ul>

          <Link
            href="/shop"
            className="flex items-center justify-center w-full h-12 bg-primary text-white font-medium rounded-[var(--radius-sm)] hover:bg-primary-60 transition-colors"
          >
            상품 검색하러 가기
          </Link>
        </div>
      </div>

      <section className="mt-10 sm:mt-12">
        <h2 className="text-lg font-semibold mb-4 text-center">결제 금액은 이렇게 구성됩니다</h2>
        <ol className="grid sm:grid-cols-2 gap-3">
          {steps.map((step, i) => (
            <li key={step.label} className="bg-surface-soft rounded-[var(--radius-lg)] p-5">
              <p className="text-xs font-semibold text-text-tertiary mb-1">{i + 1}</p>
              <p className="text-sm font-semibold text-text-primary mb-1.5">{step.label}</p>
              <p className="text-sm text-text-secondary leading-relaxed break-keep">{step.desc}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10 sm:mt-12">
        <h2 className="text-lg font-semibold mb-4 text-center">국내 배송비</h2>
        <div className="max-w-lg mx-auto border border-border rounded-[var(--radius-lg)] overflow-hidden bg-white">
          <table className="w-full text-sm">
            <tbody>
              {SHIPPING_FEE_TABLE.map((row) => (
                <tr key={row.label} className="border-b border-border-light last:border-b-0">
                  <td className="px-4 py-3 text-text-secondary">{row.label}</td>
                  <td className="px-4 py-3 text-right font-semibold text-text-primary whitespace-nowrap">{row.fee}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="max-w-lg mx-auto text-xs text-text-tertiary mt-3 leading-relaxed break-keep">
          {SHIPPING_POLICY_LABELS.note} 자세한 내용은{' '}
          <Link href="/guide" className="underline text-text-secondary">이용안내</Link>와{' '}
          <Link href="/terms" className="underline text-text-secondary">이용약관</Link>을 확인해 주세요.
        </p>
      </section>
    </div>
  );
}
