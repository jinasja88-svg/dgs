-- 보안 점검(2026-12) 후속 조치
--  1) 유료 API 일일 예산 / 사용자 한도를 원자적으로 차감하는 함수
--  2) CS 문의·반품: 사용자는 본인 건 조회·접수만 (상태·환불금액·답변은 관리자 API만 변경)
--  3) 실시간 채팅: 사용자의 직접 쓰기 정책 제거 (서버 API가 service role로 기록)
--  4) profiles.subscription_plan 을 사용자가 직접 바꾸지 못하게 보호
--  5) SECURITY DEFINER 함수의 search_path 고정

-- ─── 1. 일일 예산 ─────────────────────────────────────────────
create table if not exists public.api_usage_daily (
  usage_date date not null,
  usage_key text not null,
  calls integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (usage_date, usage_key)
);
alter table public.api_usage_daily enable row level security;
-- 정책 없음 = service role 전용

-- 한도 이내면 1 올리고 true, 이미 한도면 올리지 않고 false (동시 호출에도 한도를 넘지 않는다)
create or replace function public.consume_api_budget(p_date date, p_key text, p_limit integer)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_calls integer;
begin
  insert into public.api_usage_daily as u (usage_date, usage_key, calls)
  values (p_date, p_key, 1)
  on conflict (usage_date, usage_key) do update
    set calls = u.calls + 1, updated_at = now()
    where u.calls < p_limit
  returning u.calls into v_calls;
  return v_calls is not null and v_calls <= p_limit;
end;
$$;

create or replace function public.consume_user_quota(p_user_id uuid, p_date date, p_feature text, p_limit integer)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_calls integer;
begin
  insert into public.user_api_usage_daily as u (user_id, usage_date, feature, calls)
  values (p_user_id, p_date, p_feature, 1)
  on conflict (user_id, usage_date, feature) do update
    set calls = u.calls + 1, updated_at = now()
    where u.calls < p_limit
  returning u.calls into v_calls;
  return v_calls is not null and v_calls <= p_limit;
end;
$$;

revoke all on function public.consume_api_budget(date, text, integer) from public, anon, authenticated;
revoke all on function public.consume_user_quota(uuid, date, text, integer) from public, anon, authenticated;
grant execute on function public.consume_api_budget(date, text, integer) to service_role;
grant execute on function public.consume_user_quota(uuid, date, text, integer) to service_role;

-- ─── 2. CS 문의 / 반품 ────────────────────────────────────────
drop policy if exists "cs_inquiries_user_own" on public.cs_inquiries;
drop policy if exists cs_inquiries_select on public.cs_inquiries;
drop policy if exists cs_inquiries_insert on public.cs_inquiries;
create policy cs_inquiries_select on public.cs_inquiries
  for select using (user_id = auth.uid() or public.is_admin());
create policy cs_inquiries_insert on public.cs_inquiries
  for insert with check (
    user_id = auth.uid()
    and status = 'open'
    and admin_reply is null
    and admin_replied_at is null
  );

drop policy if exists "cs_returns_user_own" on public.cs_returns;
drop policy if exists cs_returns_select on public.cs_returns;
drop policy if exists cs_returns_insert on public.cs_returns;
create policy cs_returns_select on public.cs_returns
  for select using (user_id = auth.uid() or public.is_admin());
-- 접수는 배송 완료된 본인 주문에 한해서만 (API의 검증을 DB에서도 강제)
create policy cs_returns_insert on public.cs_returns
  for insert with check (
    user_id = auth.uid()
    and status = 'requested'
    and refund_amount is null
    and admin_note is null
    and exists (
      select 1 from public.sourcing_orders o
      where o.id = order_id and o.user_id = auth.uid() and o.status = 'delivered'
    )
  );

-- ─── 3. 실시간 채팅 ───────────────────────────────────────────
-- 대화방 생성·읽음 처리·메시지 전송은 /api/chat, /api/admin/chat 이 service role로 수행한다.
drop policy if exists cs_conv_insert on public.cs_chat_conversations;
drop policy if exists cs_conv_update on public.cs_chat_conversations;
drop policy if exists cs_msg_user_insert on public.cs_chat_messages;
drop policy if exists cs_msg_admin_insert on public.cs_chat_messages;

-- ─── 4. profiles 권한 컬럼 보호 (subscription_plan 추가) ──────
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'user';
    new.subscription_plan := 'free';
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'profiles.role cannot be changed by the user' using errcode = '42501';
  end if;
  if new.email is distinct from old.email then
    raise exception 'profiles.email cannot be changed by the user' using errcode = '42501';
  end if;
  if new.subscription_plan is distinct from old.subscription_plan then
    raise exception 'profiles.subscription_plan cannot be changed by the user' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ─── 5. search_path 고정 ──────────────────────────────────────
alter function public.is_admin() set search_path = public;
alter function public.cs_chat_touch() set search_path = public;
alter function public.handle_new_user() set search_path = public;
