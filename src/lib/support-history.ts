import { createAdminClient } from '@/lib/supabase-admin';

/** 계정 한 개의 상담·문의 이력 (채팅 상담, 1:1 문의, 반품·교환) */
export interface SupportHistoryChatMessage {
  id: string;
  conversation_id: string;
  sender: 'user' | 'admin' | 'ai';
  body: string;
  created_at: string;
}

export interface SupportHistoryInquiry {
  id: string;
  category: string;
  title: string;
  content: string;
  status: string;
  admin_reply: string | null;
  admin_replied_at: string | null;
  created_at: string;
  order_number: string | null;
}

export interface SupportHistoryReturn {
  id: string;
  order_id: string;
  return_type: string;
  reason: string;
  detail: string;
  status: string;
  refund_amount: number | null;
  /** 관리자 화면에서만 채운다 */
  admin_note?: string | null;
  created_at: string;
  order_number: string | null;
}

export interface SupportHistory {
  chat: SupportHistoryChatMessage[];
  /** 관리자 화면: AI 확인 요청 사유 등 대화방 상태 */
  conversations?: { id: string; status: string; needs_admin: boolean; admin_reason: string | null }[];
  inquiries: SupportHistoryInquiry[];
  returns: SupportHistoryReturn[];
}

/** 채팅은 최근 것부터 이만큼만 (오래된 대화가 아주 길어도 화면이 버티도록) */
const CHAT_LIMIT = 500;

/**
 * 서비스 롤로 읽으므로 userId 는 호출하는 쪽이 로그인 사용자 본인이거나
 * 관리자 확인을 마친 값이어야 한다. forAdmin 이 아니면 관리자 메모는 빼고 돌려준다.
 */
export async function getSupportHistory(userId: string, { forAdmin = false } = {}): Promise<SupportHistory> {
  const admin = createAdminClient();

  const { data: convs, error: convErr } = await admin
    .from('cs_chat_conversations')
    .select('id, status, needs_admin, admin_reason')
    .eq('user_id', userId);
  if (convErr) throw new Error(convErr.message);
  const convIds = (convs ?? []).map((c) => c.id as string);

  const [chatRes, inqRes, retRes] = await Promise.all([
    convIds.length
      ? admin
          .from('cs_chat_messages')
          .select('id, conversation_id, sender, body, created_at')
          .in('conversation_id', convIds)
          .order('created_at', { ascending: false })
          .limit(CHAT_LIMIT)
      : Promise.resolve({ data: [], error: null }),
    admin
      .from('cs_inquiries')
      .select('id, order_id, category, title, content, status, admin_reply, admin_replied_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    admin
      .from('cs_returns')
      .select('id, order_id, return_type, reason, detail, status, refund_amount, admin_note, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);
  if (chatRes.error) throw new Error(chatRes.error.message);
  if (inqRes.error) throw new Error(inqRes.error.message);
  if (retRes.error) throw new Error(retRes.error.message);

  const inquiries = inqRes.data ?? [];
  const returns = retRes.data ?? [];

  // 주문번호 붙이기
  const orderIds = [
    ...new Set([...inquiries.map((i) => i.order_id), ...returns.map((r) => r.order_id)].filter(Boolean) as string[]),
  ];
  const orderNumbers = new Map<string, string>();
  if (orderIds.length) {
    const { data: orders } = await admin.from('sourcing_orders').select('id, order_number').in('id', orderIds);
    for (const o of orders ?? []) if (o.order_number) orderNumbers.set(o.id as string, o.order_number as string);
  }

  return {
    chat: ((chatRes.data ?? []) as SupportHistoryChatMessage[]).reverse(),
    conversations: forAdmin
      ? (convs ?? []).map((c) => ({
          id: c.id as string,
          status: c.status as string,
          needs_admin: !!c.needs_admin,
          admin_reason: (c.admin_reason as string | null) ?? null,
        }))
      : undefined,
    inquiries: inquiries.map((i) => ({
      id: i.id,
      category: i.category,
      title: i.title,
      content: i.content,
      status: i.status,
      admin_reply: i.admin_reply ?? null,
      admin_replied_at: i.admin_replied_at ?? null,
      created_at: i.created_at,
      order_number: i.order_id ? orderNumbers.get(i.order_id) ?? null : null,
    })),
    returns: returns.map((r) => ({
      id: r.id,
      order_id: r.order_id,
      return_type: r.return_type,
      reason: r.reason,
      detail: r.detail,
      status: r.status,
      refund_amount: r.refund_amount ?? null,
      ...(forAdmin ? { admin_note: r.admin_note ?? null } : {}),
      created_at: r.created_at,
      order_number: orderNumbers.get(r.order_id) ?? null,
    })),
  };
}
