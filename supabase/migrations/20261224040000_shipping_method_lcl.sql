-- 국제 배송 방식에 LCL(대량·대형 화물, 부피 CBM 기준 견적) 추가. 요율표(intl_shipping_rates)는 해운·항공만 쓴다.
alter table public.sourcing_orders drop constraint if exists sourcing_orders_shipping_method_check;
alter table public.sourcing_orders add constraint sourcing_orders_shipping_method_check
  check (shipping_method in ('sea', 'air', 'lcl'));
