-- 주문 옵션: 배송대행 파트너의 부가 서비스(포장 보강, 유료 보험)와 물류센터 요청사항
alter table public.sourcing_orders
  add column if not exists packing_reinforce boolean not null default false,
  add column if not exists insurance_requested boolean not null default false,
  add column if not exists request_note text;
