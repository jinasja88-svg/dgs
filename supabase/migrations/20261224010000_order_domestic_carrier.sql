-- 통관 후 국내 택배사. 기본은 CJ대한통운, 대형·중량 화물은 경동·대신택배(착불)로 인계된다.
alter table public.sourcing_orders
  add column if not exists domestic_carrier text
    check (domestic_carrier is null or domestic_carrier in ('cj', 'kyungdong', 'daesin', 'other'));
