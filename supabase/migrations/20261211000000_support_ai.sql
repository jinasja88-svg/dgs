-- 1:1 상담 AI 응대
-- - cs_chat_messages.sender 에 'ai' 추가 (AI 상담원 답변)
-- - 대화방별 AI 사용 여부, 관리자 확인 필요 표시, 관리자가 답한 뒤 AI 일시 정지 시각

do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public' and rel.relname = 'cs_chat_messages'
      and con.contype = 'c' and pg_get_constraintdef(con.oid) ilike '%sender%'
  loop
    execute format('alter table public.cs_chat_messages drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.cs_chat_messages
  add constraint cs_chat_messages_sender_check check (sender in ('user', 'admin', 'ai'));

alter table public.cs_chat_conversations
  add column if not exists ai_enabled boolean not null default true,
  add column if not exists needs_admin boolean not null default false,
  add column if not exists admin_reason text,
  add column if not exists needs_admin_at timestamptz,
  add column if not exists ai_paused_until timestamptz;

-- 새 메시지 → 대화방 요약/미읽음 갱신. AI 답변은 고객 미읽음만 올리고 관리자 미읽음은 그대로 둔다.
create or replace function public.cs_chat_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.cs_chat_conversations
    set last_message    = new.body,
        last_message_at = new.created_at,
        updated_at      = now(),
        unread_admin    = case new.sender when 'user' then unread_admin + 1 when 'admin' then 0 else unread_admin end,
        unread_user     = case when new.sender in ('admin', 'ai') then unread_user + 1 else 0 end
  where id = new.conversation_id;
  return new;
end;
$$;
