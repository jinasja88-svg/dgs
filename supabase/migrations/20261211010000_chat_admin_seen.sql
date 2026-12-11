-- 관리자 상담 내역: 봤음/안봤음 표시
-- 안봤음 = 마지막 메시지가 관리자가 마지막으로 본 시각보다 뒤 (고객·AI 메시지가 새로 오면 다시 안봤음)
alter table public.cs_chat_conversations
  add column if not exists admin_seen_at timestamptz,
  add column if not exists last_sender text check (last_sender in ('user', 'admin', 'ai')),
  add column if not exists message_count integer not null default 0;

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
        last_sender     = new.sender,
        message_count   = message_count + 1,
        updated_at      = now(),
        unread_admin    = case new.sender when 'user' then unread_admin + 1 when 'admin' then 0 else unread_admin end,
        unread_user     = case when new.sender in ('admin', 'ai') then unread_user + 1 else 0 end,
        -- 관리자가 직접 답했으면 그 대화는 본 것이다
        admin_seen_at   = case when new.sender = 'admin' then greatest(coalesce(admin_seen_at, new.created_at), new.created_at) else admin_seen_at end
  where id = new.conversation_id;
  return new;
end;
$$;

-- 기존 대화 채우기
update public.cs_chat_conversations c
   set message_count = s.cnt,
       last_sender   = s.last_sender
  from (
    select conversation_id,
           count(*)::int as cnt,
           (array_agg(sender order by created_at desc))[1] as last_sender
      from public.cs_chat_messages
     group by conversation_id
  ) s
 where s.conversation_id = c.id;

-- 관리자 미읽음이 없고 확인 요청도 없던 대화는 본 것으로 시작
update public.cs_chat_conversations
   set admin_seen_at = coalesce(last_message_at, now())
 where admin_seen_at is null
   and unread_admin = 0
   and needs_admin = false;

create index if not exists cs_chat_conversations_last_message_at_idx
  on public.cs_chat_conversations (last_message_at desc);
