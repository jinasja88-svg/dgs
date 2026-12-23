-- 보관 주문의 보관 장소: cn = 중국 물류센터(출고 때마다 국제운송), kr = 통관 뒤 한국 창고(군포 3PL, 국내 택배로 나눠 출고)
alter table public.sourcing_orders
  add column if not exists stock_location text not null default 'cn' check (stock_location in ('cn', 'kr'));
