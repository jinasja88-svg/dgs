-- 배송대행 파트너(동백인터내셔널)와의 거래 조건. 협의로 바뀌는 값(구매 수수료율, 제휴 환급율, B2B 협력 조건)을
-- 관리자가 화면에서 고친다. 한 줄만 둔다. service role 전용 — 고객 화면과 상담 AI 에는 노출하지 않는다.
create table if not exists public.partner_terms (
  id smallint primary key default 1 check (id = 1),
  purchase_fee_rate numeric(5,4) not null default 0.05 check (purchase_fee_rate >= 0 and purchase_fee_rate <= 0.5),
  purchase_rebate_rate numeric(5,4) not null default 0.02 check (purchase_rebate_rate >= 0 and purchase_rebate_rate <= 0.5),
  shipping_rebate_rate numeric(5,4) not null default 0.04 check (shipping_rebate_rate >= 0 and shipping_rebate_rate <= 0.5),
  -- 제휴(환급)가 확정되었는지
  rebate_active boolean not null default false,
  -- B2B 협력 단가·대량/정기 물량 조건 등 협의 내용 메모
  b2b_note text,
  updated_at timestamptz not null default now()
);
insert into public.partner_terms (id) values (1) on conflict (id) do nothing;
alter table public.partner_terms enable row level security;
revoke all on public.partner_terms from anon, authenticated;
