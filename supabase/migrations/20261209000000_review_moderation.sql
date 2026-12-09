-- 리뷰(사용자 생성 콘텐츠) 신고·차단 — App Store 가이드라인 1.2
-- 1) 신고된 리뷰는 즉시 공개 목록에서 숨기고(hidden_at), 운영자가 확인 후 복구하거나 삭제한다.
alter table public.sourcing_reviews add column if not exists hidden_at timestamptz;

-- 2) 신고 기록 — 서버 API(service role)에서만 읽고 쓴다.
create table if not exists public.review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.sourcing_reviews(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (review_id, reporter_id)
);
create index if not exists idx_review_reports_open on public.review_reports (created_at desc) where resolved_at is null;
alter table public.review_reports enable row level security;

-- 3) 사용자 차단 — 차단한 사용자가 쓴 리뷰는 차단한 사람에게 보이지 않는다.
create table if not exists public.user_blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_user_id),
  check (user_id <> blocked_user_id)
);
alter table public.user_blocks enable row level security;
drop policy if exists "Users can view own blocks" on public.user_blocks;
create policy "Users can view own blocks" on public.user_blocks
  for select using (auth.uid() = user_id);
