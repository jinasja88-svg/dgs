-- 배송대행 파트너(동백인터내셔널) 연동: 주문의 세부 진행 단계, 국제운송비 견적·추가 결제, 검수 결과.
-- status(6단계)는 그대로 두고, 그 안의 세부 단계를 fulfillment_stage 로 기록한다 (src/lib/fulfillment.ts).

alter table public.sourcing_orders
  add column if not exists fulfillment_stage text,
  add column if not exists stage_history jsonb not null default '[]'::jsonb,
  add column if not exists shipping_method text not null default 'sea',
  add column if not exists partner_order_no text,
  add column if not exists cn_tracking_number text,
  add column if not exists weight_kg numeric,
  add column if not exists inspection_result text,
  add column if not exists inspection_note text,
  add column if not exists intl_shipping_fee integer,
  add column if not exists intl_quoted_at timestamptz,
  add column if not exists intl_paid_at timestamptz,
  add column if not exists intl_payment_key text,
  add column if not exists exported_at timestamptz;

alter table public.sourcing_orders drop constraint if exists sourcing_orders_fulfillment_stage_check;
alter table public.sourcing_orders add constraint sourcing_orders_fulfillment_stage_check
  check (fulfillment_stage is null or fulfillment_stage in (
    'cn_ordered', 'cn_shipped', 'warehouse_in', 'quote_sent', 'quote_paid',
    'packed', 'departed', 'customs', 'kr_delivery'
  ));

alter table public.sourcing_orders drop constraint if exists sourcing_orders_shipping_method_check;
alter table public.sourcing_orders add constraint sourcing_orders_shipping_method_check
  check (shipping_method in ('sea', 'air'));

alter table public.sourcing_orders drop constraint if exists sourcing_orders_inspection_result_check;
alter table public.sourcing_orders add constraint sourcing_orders_inspection_result_check
  check (inspection_result is null or inspection_result in ('ok', 'issue'));

alter table public.sourcing_orders drop constraint if exists sourcing_orders_intl_shipping_fee_check;
alter table public.sourcing_orders add constraint sourcing_orders_intl_shipping_fee_check
  check (intl_shipping_fee is null or intl_shipping_fee >= 0);

comment on column public.sourcing_orders.fulfillment_stage is '구매 진행중/배송중 안의 세부 단계 (파트너 창고 입고, 견적, 통관 등)';
comment on column public.sourcing_orders.intl_shipping_fee is '국제운송·통관비 견적 (원). 입고·검수 후 관리자가 입력, 고객이 추가 결제';
comment on column public.sourcing_orders.exported_at is '파트너 주문서(엑셀)로 내보낸 시각';

-- 공급자(1688 판매자)별 딸깍소싱 실제 주문 실적. 주문 항목(items[].seller_id)과 검수 결과로 집계한다.
create or replace function public.get_seller_stats(p_seller_id text)
returns table (delivered_orders bigint, inspected_orders bigint, issue_orders bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    count(*) filter (where o.status = 'delivered'),
    count(*) filter (where o.inspection_result is not null),
    count(*) filter (where o.inspection_result = 'issue')
  from public.sourcing_orders o
  where o.status in ('purchasing', 'shipping', 'delivered')
    and exists (
      select 1 from jsonb_array_elements(o.items) it
      where it->>'seller_id' = p_seller_id
    );
$$;

revoke all on function public.get_seller_stats(text) from public, anon, authenticated;
grant execute on function public.get_seller_stats(text) to service_role;
