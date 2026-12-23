-- 한국 창고(군포 3PL) 보관 조건. 파트너와 정해지면 관리자가 넣는다.
alter table public.partner_terms
  -- 국내 출고 1건의 기본 출고비(원). 출고 신청 견적 칸에 미리 채워진다
  add column if not exists kr_release_base_fee integer check (kr_release_base_fee is null or (kr_release_base_fee >= 0 and kr_release_base_fee <= 10000000)),
  -- 고객에게 보여 줄 보관료·출고비 안내 (체크아웃, 주문 상세). 비어 있으면 "담당자가 안내"
  add column if not exists kr_storage_notice text,
  -- 군포 창고 입고 주소·수취인 표기 등 내부 처리 메모 (주문서를 올릴 때 참고)
  add column if not exists kr_inbound_note text;
