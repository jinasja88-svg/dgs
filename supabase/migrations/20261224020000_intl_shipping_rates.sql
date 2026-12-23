-- 국제운송비 요율표 (배송대행 파트너 요금). 관리자가 입력해 두면 견적 금액을 무게로 자동 계산한다.
create table if not exists public.intl_shipping_rates (
  id bigint generated always as identity primary key,
  method text not null check (method in ('sea', 'air')),
  max_weight_kg numeric(8,2) not null check (max_weight_kg > 0),
  fee_krw integer not null check (fee_krw >= 0),
  updated_at timestamptz not null default now(),
  unique (method, max_weight_kg)
);
alter table public.intl_shipping_rates enable row level security;
-- 정책 없음: service role 만 읽고 쓴다 (관리자 API 경유)
revoke all on public.intl_shipping_rates from anon, authenticated;
