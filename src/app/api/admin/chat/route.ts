import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';

/** 담당자가 답한 뒤 AI가 쉬는 시간 */
const ADMIN_TAKEOVER_MS = 60 * 60_000;

async function requireAdmin() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 }), user: null };
  if (!(await isAdmin(user.id))) return { error: NextResponse.json({ error: '권한이 없습니다' }, { status: 403 }), user: null };
  return { error: null, user };
}

// GET            → 대화 목록(고객 이메일/이름 포함, 메시지 있는 것만)
// GET ?conversation_id=X → 해당 대화 메시지 + unread_admin 0 으로 리셋
export async function GET(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  const admin = createAdminClient();
  const conversationId = new URL(request.url).searchParams.get('conversation_id');

  if (conversationId) {
    const { data: messages, error: mErr } = await admin
      .from('cs_chat_messages')
      .select('id, conversation_id, sender, body, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (mErr) return NextResponse.json({ error: mErr.message }, { status: 500 });

    // 관리자가 열람했으므로 미읽음 초기화 + 봤음 표시
    await admin
      .from('cs_chat_conversations')
      .update({ unread_admin: 0, admin_seen_at: new Date().toISOString() })
      .eq('id', conversationId);

    return NextResponse.json({ messages: messages ?? [] });
  }

  const { data: convs, error: cErr } = await admin
    .from('cs_chat_conversations')
    .select('id, user_id, status, last_message, last_message_at, last_sender, message_count, admin_seen_at, unread_admin, ai_enabled, ai_paused_until, needs_admin, admin_reason, needs_admin_at, created_at')
    .not('last_message', 'is', null)
    .order('last_message_at', { ascending: false });
  if (cErr) return NextResponse.json({ error: cErr.message }, { status: 500 });

  const rows = convs ?? [];
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const profileMap: Record<string, { name: string | null; email: string | null }> = {};
  if (userIds.length) {
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, name, email')
      .in('id', userIds);
    for (const p of profiles ?? []) profileMap[p.id] = { name: p.name ?? null, email: p.email ?? null };
  }

  const now = Date.now();
  const conversations = rows
    .map((r) => ({
      ...r,
      ai_paused: !!r.ai_paused_until && Date.parse(r.ai_paused_until) > now,
      // 마지막 메시지가 관리자가 본 시각보다 뒤면 안봤음 (고객·AI 메시지가 새로 오면 다시 안봤음)
      seen: !!r.admin_seen_at && !!r.last_message_at && Date.parse(r.admin_seen_at) >= Date.parse(r.last_message_at),
      profile: profileMap[r.user_id] ?? { name: null, email: null },
    }))
    // 안본 대화 → 확인 필요 → 최근 순
    .sort(
      (a, b) =>
        Number(a.seen) - Number(b.seen) ||
        Number(b.needs_admin) - Number(a.needs_admin) ||
        Date.parse(b.last_message_at ?? '') - Date.parse(a.last_message_at ?? '')
    );

  const summary = {
    total: conversations.length,
    unseen: conversations.filter((c) => !c.seen).length,
    needs_admin: conversations.filter((c) => c.needs_admin).length,
  };

  return NextResponse.json({ conversations, summary });
}

// POST { conversation_id, body } → 관리자 답변 전송
export async function POST(request: NextRequest) {
  const { error, user } = await requireAdmin();
  if (error) return error;

  let body: { conversation_id?: string; body?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다' }, { status: 400 });
  }
  const conversationId = body.conversation_id;
  const text = (body.body || '').trim();
  if (!conversationId || !text) {
    return NextResponse.json({ error: '대화와 메시지를 확인해주세요' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error: iErr } = await admin
    .from('cs_chat_messages')
    .insert({ conversation_id: conversationId, sender: 'admin', sender_id: user!.id, body: text })
    .select('id, conversation_id, sender, body, created_at')
    .single();
  if (iErr) return NextResponse.json({ error: iErr.message }, { status: 500 });

  // 담당자가 답했으니 확인 필요 표시를 내리고, 대화가 이어지는 동안 AI가 끼어들지 않게 잠시 멈춘다
  await admin
    .from('cs_chat_conversations')
    .update({
      needs_admin: false,
      admin_reason: null,
      ai_paused_until: new Date(Date.now() + ADMIN_TAKEOVER_MS).toISOString(),
    })
    .eq('id', conversationId);

  return NextResponse.json(data, { status: 201 });
}

// PATCH { conversation_id, ai_enabled?, resolved?, resume_ai?, seen? }
// seen: 봤음(true) / 안봤음(false) 직접 표시
// ai_enabled: 이 대화방의 AI 응대 켜기/끄기, resolved: 확인 필요 표시 해제, resume_ai: 담당자 응대 후 멈춘 AI를 바로 재개
export async function PATCH(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  let body: { conversation_id?: string; ai_enabled?: boolean; resolved?: boolean; resume_ai?: boolean; seen?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다' }, { status: 400 });
  }
  if (!body.conversation_id) {
    return NextResponse.json({ error: '대화를 확인해주세요' }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  if (typeof body.ai_enabled === 'boolean') update.ai_enabled = body.ai_enabled;
  if (body.resolved) {
    update.needs_admin = false;
    update.admin_reason = null;
  }
  if (body.resume_ai) update.ai_paused_until = null;
  if (typeof body.seen === 'boolean') update.admin_seen_at = body.seen ? new Date().toISOString() : null;
  if (!Object.keys(update).length) {
    return NextResponse.json({ error: '변경할 내용이 없습니다' }, { status: 400 });
  }

  const { data, error: uErr } = await createAdminClient()
    .from('cs_chat_conversations')
    .update(update)
    .eq('id', body.conversation_id)
    .select('id, ai_enabled, ai_paused_until, needs_admin, admin_reason')
    .single();
  if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 });

  return NextResponse.json(data);
}
