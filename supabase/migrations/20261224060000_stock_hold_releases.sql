-- 물류센터 보관 후 나눠 받기 (배송대행 파트너의 재고 등록 · 재고 출고신청).
-- 주문 상품을 파트너 물류센터에 재고로 보관하고, 고객이 필요한 수량만큼 출고를 신청한다.
alter table public.sourcing_orders
  add column if not exists stock_hold boolean not null default false;

create table if not exists public.stock_releases (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sourcing_orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- 주문 안에서의 출고 순번. 결제 ID 는 주문번호-REL{release_no}
  release_no integer not null check (release_no > 0),
  -- [{ index: 주문 items 배열의 위치, quantity }]
  items jsonb not null,
  shipping_address jsonb not null,
  shipping_method text not null default 'sea' check (shipping_method in ('sea', 'air')),
  note text,
  status text not null default 'requested' check (status in ('requested', 'quoted', 'paid', 'shipped', 'cancelled')),
  fee_krw integer check (fee_krw is null or fee_krw >= 0),
  quoted_at timestamptz,
  paid_at timestamptz,
  payment_key text,
  tracking_number text,
  domestic_carrier text,
  exported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, release_no)
);
create index if not exists stock_releases_user_idx on public.stock_releases (user_id, created_at desc);
create index if not exists stock_releases_status_idx on public.stock_releases (status);

alter table public.stock_releases enable row level security;
-- 정책 없음: service role 만 읽고 쓴다. 고객은 본인 확인을 거친 API(/api/sourcing/orders/[id]/releases)로만 본다.
drop policy if exists "stock_releases_select_own" on public.stock_releases;
revoke all on public.stock_releases from anon, authenticated;
