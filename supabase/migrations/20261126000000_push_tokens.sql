-- 모바일 앱 푸시 알림 기기 토큰. API 라우트(service role)만 접근한다.
create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);

-- 정책 없음 = anon/authenticated 전부 차단 (api_call_logs 와 동일한 방식)
alter table public.push_tokens enable row level security;
