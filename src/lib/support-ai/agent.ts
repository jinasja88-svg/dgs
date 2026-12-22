/**
 * 1:1 상담 AI 응대.
 * 고객 메시지가 저장된 뒤 /api/chat 이 after() 로 호출한다.
 * - AI가 답할 수 있으면 sender='ai' 로 답변을 남긴다.
 * - 관리자 판단이 필요하면 대화방에 needs_admin 을 켜고, 관리자(profiles.role='admin')의 앱으로만 푸시를 보낸다.
 * - AI를 끈 대화방, 관리자가 방금 답한 대화방(ai_paused_until), 한도 초과·오류일 때는 AI 대신 관리자에게 알린다.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { createAdminClient } from '@/lib/supabase-admin';
import { createClaudeMessage, getClaudeJsonText, hasClaudeKeys } from '@/lib/claude';
import { consumeDailyBudget } from '@/lib/rate-limit';
import { sendPushToAdmins } from '@/lib/push';
import { SUPPORT_AI_GUIDE } from './knowledge';
import { buildCustomerContext, getFaqText } from './context';
import { getTierModel, routeSupportMessage } from './router';

const HISTORY_LIMIT = 30;

function readLimit(raw: string | undefined, fallback: number): number {
  if (raw == null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    needs_admin: { type: 'boolean' },
    admin_summary: { type: 'string' },
  },
  required: ['reply', 'needs_admin', 'admin_summary'],
  additionalProperties: false,
} as const;

type AiDecision = { reply: string; needs_admin: boolean; admin_summary: string };

type ConversationRow = {
  id: string;
  user_id: string;
  ai_enabled: boolean;
  needs_admin: boolean;
  ai_paused_until: string | null;
  unread_admin: number;
};

type MessageRow = { id: string; sender: 'user' | 'admin' | 'ai'; body: string; created_at: string };

const FALLBACK_REPLY = '문의 주셔서 감사합니다. 담당자가 확인한 뒤 이 채팅으로 답변드리겠습니다.';

function adminChatUrl(conversationId: string) {
  return `/admin/chat?c=${conversationId}`;
}

function preview(text: string, max = 80) {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

/** 관리자 확인 필요로 표시하고 관리자에게 푸시. 이미 표시된 대화면 다시 보내지 않는다 */
async function escalate(conv: ConversationRow, reason: string, customerName: string) {
  if (conv.needs_admin) return;
  const admin = createAdminClient();
  const { data: updated } = await admin
    .from('cs_chat_conversations')
    .update({ needs_admin: true, admin_reason: reason, needs_admin_at: new Date().toISOString() })
    .eq('id', conv.id)
    .eq('needs_admin', false)
    .select('id');
  if (!updated?.length) return; // 다른 요청이 먼저 표시함
  await sendPushToAdmins({
    title: `상담 확인 필요 · ${customerName}`,
    body: preview(reason, 110),
    url: adminChatUrl(conv.id),
  });
}

function toClaudeMessages(rows: MessageRow[]): Anthropic.Beta.BetaMessageParam[] {
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of rows) {
    if (m.sender === 'user') {
      messages.push({ role: 'user', content: m.body });
    } else {
      // 담당자 답변도 상담원 쪽 발화로 넣되 구분해 준다
      messages.push({ role: 'assistant', content: m.sender === 'admin' ? `[담당자] ${m.body}` : m.body });
    }
  }
  while (messages.length && messages[0].role !== 'user') messages.shift();
  // 마지막 차례가 고객이 아니면 답할 것이 없다
  if (messages.at(-1)?.role !== 'user') return [];
  return messages;
}

function parseDecision(text: string | null): AiDecision | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Partial<AiDecision>;
    if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) return null;
    return {
      reply: parsed.reply.trim().slice(0, 2000),
      needs_admin: parsed.needs_admin === true,
      admin_summary: typeof parsed.admin_summary === 'string' ? parsed.admin_summary.trim() : '',
    };
  } catch {
    return null;
  }
}

export async function runSupportAiReply(conversationId: string): Promise<void> {
  const admin = createAdminClient();

  const { data: convData } = await admin
    .from('cs_chat_conversations')
    .select('id, user_id, ai_enabled, needs_admin, ai_paused_until, unread_admin')
    .eq('id', conversationId)
    .maybeSingle();
  const conv = convData as ConversationRow | null;
  if (!conv) return;

  const { data: msgData } = await admin
    .from('cs_chat_messages')
    .select('id, sender, body, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(HISTORY_LIMIT);
  const history = ((msgData ?? []) as MessageRow[]).reverse();
  const last = history.at(-1);
  if (!last || last.sender !== 'user') return;

  const { data: profile } = await admin
    .from('profiles')
    .select('name, email')
    .eq('id', conv.user_id)
    .maybeSingle();
  const customerName = profile?.name || profile?.email?.split('@')[0] || '고객';

  // AI를 쓰지 않는 상황: 관리자가 직접 응대하도록 새 문의만 알린다 (미읽음이 쌓이는 동안은 한 번만)
  const pausedUntil = conv.ai_paused_until ? Date.parse(conv.ai_paused_until) : 0;
  const aiActive = conv.ai_enabled && pausedUntil <= Date.now() && hasClaudeKeys();
  if (!aiActive) {
    if (conv.unread_admin <= 1) {
      await sendPushToAdmins({
        title: `새 상담 메시지 · ${customerName}`,
        body: preview(last.body, 110),
        url: adminChatUrl(conv.id),
      });
    }
    return;
  }

  const dailyLimit = readLimit(process.env.SUPPORT_AI_DAILY_LIMIT, 500);
  const perUserLimit = readLimit(process.env.SUPPORT_AI_USER_DAILY_LIMIT, 40);
  const withinBudget =
    (await consumeDailyBudget('support_ai', dailyLimit)) &&
    (await consumeDailyBudget(`support_ai:${conv.user_id}`, perUserLimit));
  if (!withinBudget) {
    await escalate(conv, `AI 상담 한도 초과로 직접 응대 필요: "${preview(last.body)}"`, customerName);
    return;
  }

  const messages = toClaudeMessages(history);
  if (!messages.length) return;

  const [faqText, customerContext] = await Promise.all([
    getFaqText(),
    buildCustomerContext(conv.user_id, { name: profile?.name ?? null, alreadyEscalated: conv.needs_admin }),
  ]);
  // 고정 안내 → FAQ(가끔 바뀜) → 고객 정보(매번 바뀜) 순서로 두어 앞부분이 캐시되게 한다
  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: 'text', text: SUPPORT_AI_GUIDE, cache_control: { type: 'ephemeral' } },
  ];
  if (faqText) system.push({ type: 'text', text: faqText, cache_control: { type: 'ephemeral' } });
  system.push({ type: 'text', text: customerContext });

  // 메시지마다 Haiku / Sonnet 을 고른다 (router.ts)
  const route = routeSupportMessage({ text: last.body, history, alreadyEscalated: conv.needs_admin });
  const ask = async (model: string) => {
    const startedAt = Date.now();
    const call = () =>
      createClaudeMessage(
        {
          model,
          max_tokens: 4000,
          output_config: {
            effort: 'low', // 채팅 응답 속도 우선
            format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
          },
          system,
          messages,
        },
        { label: 'support-ai', timeoutMs: 45_000 }
      );
    let response = await call();
    // Sonnet 5.6 은 스키마에 맞추지 못하면 200 + schema_enforcement_failed 로 끝난다. 한 번만 다시 묻는다
    if (response?.stop_reason === 'schema_enforcement_failed') response = await call();
    const result = parseDecision(getClaudeJsonText(response));
    console.info(
      `[support-ai] conv=${conversationId} model=${model} route=${route.tier}(${route.reason}) ` +
        `stop=${response?.stop_reason ?? 'error'} ok=${!!result} needs_admin=${result?.needs_admin ?? '-'} ${Date.now() - startedAt}ms`
    );
    return result;
  };

  let decision = await ask(route.model);
  // 빠른 모델이 실패·거절하면 상위 모델로 한 번 더
  if (!decision && route.tier === 'fast') {
    const smartModel = getTierModel('smart');
    if (smartModel !== route.model) decision = await ask(smartModel);
  }

  // 답을 만드는 사이 고객이 또 보냈으면 이 답은 버린다 (새 메시지의 작업이 이어서 답한다)
  const { data: newest } = await admin
    .from('cs_chat_messages')
    .select('id')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (newest?.id !== last.id) return;

  if (!decision) {
    await admin.from('cs_chat_messages').insert({ conversation_id: conversationId, sender: 'ai', body: FALLBACK_REPLY });
    await escalate(conv, `AI가 답하지 못한 문의: "${preview(last.body)}"`, customerName);
    return;
  }

  await admin.from('cs_chat_messages').insert({ conversation_id: conversationId, sender: 'ai', body: decision.reply });

  if (decision.needs_admin) {
    await escalate(conv, decision.admin_summary || `"${preview(last.body)}"`, customerName);
  }
}
