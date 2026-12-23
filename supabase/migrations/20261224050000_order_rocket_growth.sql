-- 쿠팡 로켓그로스 입고 대행 신청 여부. 상품별 바코드·라벨 상품명은 items(jsonb)의 rocket_barcode / rocket_label_name 에 담는다.
alter table public.sourcing_orders add column if not exists rocket_growth boolean not null default false;
