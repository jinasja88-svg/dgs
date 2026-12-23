-- 관리자가 주문에 남기는 고객 안내(품절·가격 변동·옵션 변경 등). 고객 주문 상세에 보이고 알림이 간다.
alter table public.sourcing_orders
  add column if not exists customer_notice text,
  add column if not exists customer_notice_at timestamptz;
