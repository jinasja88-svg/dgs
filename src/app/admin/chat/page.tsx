'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Send, MessagesSquare, Bot, AlertTriangle, ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { announceAdminUnseen } from '@/lib/use-admin-unseen';
import { mergeChatMessages } from '@/lib/support-chat';

interface Conversation {
  id: string;
  user_id: string;
  status: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_admin: number;
  ai_enabled: boolean;
  ai_paused_until: string | null;
  /** 서버가 계산: 관리자 응대 후 AI가 쉬는 중 */
  ai_paused: boolean;
  needs_admin: boolean;
  admin_reason: string | null;
  needs_admin_at: string | null;
  /** 서버가 계산: 마지막 메시지 이후 관리자가 봤는지 */
  seen: boolean;
  profile: { name: string | null; email: string | null };
}

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender: 'user' | 'admin' | 'ai';
  body: string;
  created_at: string;
}

const LIST_POLL_MS = 4000;
const MSG_POLL_MS = 3000;

export default function AdminChatPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [updating, setUpdating] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<string | null>(null);
  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/chat', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setConversations(data.conversations ?? []);
      if (data.summary) announceAdminUnseen(data.summary.unseen);
    } catch {}
  }, []);

  const loadMessages = useCallback(
    async (convId: string, scroll = false) => {
      try {
        const res = await fetch(`/api/admin/chat?conversation_id=${convId}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        // 그사이 다른 대화를 골랐으면 늦게 온 응답은 버린다 (이전 대화 메시지가 잠깐 보이는 것 방지)
        if (selectedRef.current !== convId) return;
        const next = ((data.messages as ChatMessage[]) ?? []).filter((m) => m.conversation_id === convId);
        setMessages((prev) => {
          const base = prev.length > 0 && prev[0].conversation_id !== convId ? [] : prev;
          const merged = mergeChatMessages(base, next);
          if (merged !== prev || scroll) scrollToBottom();
          return merged;
        });
      } catch {}
    },
    [scrollToBottom]
  );

  // 푸시 알림에서 들어오면 (/admin/chat?c=대화ID) 그 대화를 연다
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('c');
    if (c) setSelectedId(c);
  }, []);

  // 대화 목록 폴링
  useEffect(() => {
    loadConversations();
    const t = setInterval(loadConversations, LIST_POLL_MS);
    return () => clearInterval(t);
  }, [loadConversations]);

  // 선택 대화 메시지 폴링
  useEffect(() => {
    if (!selectedId) return;
    loadMessages(selectedId, true);
    const t = setInterval(() => loadMessages(selectedId), MSG_POLL_MS);
    return () => clearInterval(t);
  }, [selectedId, loadMessages]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !selectedId || sending) return;
    setSending(true);
    setInput('');
    try {
      const res = await fetch('/api/admin/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: selectedId, body: text }),
      });
      if (res.ok) {
        const m = (await res.json()) as ChatMessage;
        if (selectedRef.current === m.conversation_id) setMessages((prev) => mergeChatMessages(prev, [m]));
        scrollToBottom();
        loadConversations();
      } else {
        setInput(text);
      }
    } catch {
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  const updateConversation = async (patch: { ai_enabled?: boolean; resolved?: boolean; resume_ai?: boolean }) => {
    if (!selectedId || updating) return;
    setUpdating(true);
    try {
      const res = await fetch('/api/admin/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: selectedId, ...patch }),
      });
      if (res.ok) await loadConversations();
    } finally {
      setUpdating(false);
    }
  };

  const isAiPaused = (c: Conversation) => c.ai_paused;
  // 서버가 안본 대화 → 확인 필요 → 최근 순으로 정렬해 보낸다
  const sortedConversations = conversations;

  const label = (c: Conversation) =>
    c.profile.name || c.profile.email || `사용자 ${c.user_id.slice(0, 8)}`;
  const selectedConversation = conversations.find((c) => c.id === selectedId) ?? null;

  return (
    <div>
      <h1 className="text-xl font-bold text-text-primary mb-1">실시간 상담</h1>
      <p className="text-sm text-text-tertiary mb-5">
        AI 상담원이 먼저 답하고, 관리자 판단이 필요한 대화는 위에 &quot;확인 필요&quot;로 올라오며 관리자 앱으로 알림이 갑니다.
        관리자가 답하면 그 대화의 AI는 1시간 동안 멈춥니다.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-[300px_1fr] gap-4 h-[calc(100dvh-var(--mobile-bottom-nav-height)-var(--safe-area-bottom)-260px)] md:h-[calc(100vh-220px)] min-h-[420px]">
        {/* 대화 목록 — 모바일에서는 대화를 고르면 목록 대신 대화가 보인다 */}
        <div className={cn('bg-white border border-border rounded-[var(--radius-lg)] overflow-y-auto', selectedId && 'hidden md:block')}>
          {conversations.length === 0 ? (
            <p className="text-sm text-text-tertiary text-center py-10">아직 문의가 없습니다.</p>
          ) : (
            sortedConversations.map((c) => (
              <button
                key={c.id}
                onClick={() => { setSelectedId(c.id); setMessages([]); }}
                className={cn(
                  'w-full text-left px-4 py-3 border-b border-border-light hover:bg-surface-soft transition-colors',
                  selectedId === c.id && 'bg-primary-5'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 min-w-0">
                    {!c.seen && selectedId !== c.id && (
                      <span aria-label="안 봄" className="w-2 h-2 rounded-full bg-primary flex-shrink-0" />
                    )}
                    <span className={cn('text-sm text-text-primary truncate', !c.seen && selectedId !== c.id ? 'font-bold' : 'font-medium')}>
                      {label(c)}
                    </span>
                  </span>
                  {c.unread_admin > 0 && selectedId !== c.id && (
                    <span className="flex-shrink-0 min-w-5 h-5 px-1.5 bg-primary text-white text-[11px] font-bold rounded-full flex items-center justify-center">
                      {c.unread_admin}
                    </span>
                  )}
                </div>
                {(c.needs_admin || !c.ai_enabled) && (
                  <div className="flex gap-1 mt-0.5">
                    {c.needs_admin && (
                      <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-semibold">확인 필요</span>
                    )}
                    {!c.ai_enabled && (
                      <span className="px-1.5 py-0.5 rounded bg-surface-strong text-text-secondary text-[10px] font-semibold">AI 꺼짐</span>
                    )}
                  </div>
                )}
                <p className="text-[11px] text-text-tertiary truncate">ID: {c.user_id}</p>
                {c.profile.email && c.profile.name && (
                  <p className="text-[11px] text-text-tertiary truncate">{c.profile.email}</p>
                )}
                <p className="text-xs text-text-tertiary truncate mt-0.5">{c.last_message || '—'}</p>
              </button>
            ))
          )}
        </div>

        {/* 메시지 스레드 */}
        <div className={cn('bg-white border border-border rounded-[var(--radius-lg)] flex-col overflow-hidden', selectedId ? 'flex' : 'hidden md:flex')}>
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-text-tertiary gap-2">
              <MessagesSquare className="w-8 h-8" />
              <p className="text-sm">목록에서 대화를 선택하세요.</p>
            </div>
          ) : (
            <>
              <div className="border-b border-border px-4 py-3 bg-white flex-shrink-0">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => { setSelectedId(null); setMessages([]); }}
                    aria-label="대화 목록으로"
                    className="md:hidden -ml-2 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-surface-soft"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-text-primary truncate">
                      {selectedConversation ? label(selectedConversation) : '고객 대화'}
                    </p>
                    {selectedConversation && (
                      <p className="text-[11px] text-text-tertiary truncate">
                        ID: {selectedConversation.user_id}
                      </p>
                    )}
                  </div>
                  {selectedConversation && (
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {isAiPaused(selectedConversation) && selectedConversation.ai_enabled && (
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => updateConversation({ resume_ai: true })}
                          className="px-2.5 py-1 text-xs rounded-full border border-border text-text-secondary hover:border-ink"
                          title="관리자가 답한 뒤 1시간 동안 AI가 쉬고 있습니다"
                        >
                          AI 다시 켜기
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => updateConversation({ ai_enabled: !selectedConversation.ai_enabled })}
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-full border transition-colors',
                          selectedConversation.ai_enabled
                            ? 'border-primary text-primary hover:bg-primary-5'
                            : 'border-border text-text-tertiary hover:border-ink'
                        )}
                      >
                        <Bot className="w-3.5 h-3.5" />
                        {selectedConversation.ai_enabled
                          ? isAiPaused(selectedConversation) ? 'AI 일시정지' : 'AI 응대 중'
                          : 'AI 꺼짐'}
                      </button>
                    </div>
                  )}
                  {selectedConversation?.unread_admin ? (
                    <span className="flex-shrink-0 min-w-5 h-5 px-1.5 bg-primary text-white text-[11px] font-bold rounded-full flex items-center justify-center">
                      {selectedConversation.unread_admin}
                    </span>
                  ) : null}
                </div>
              </div>
              {selectedConversation?.needs_admin && (
                <div className="flex items-start gap-2 px-4 py-2.5 bg-red-50 border-b border-red-100 flex-shrink-0">
                  <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <p className="flex-1 text-xs text-red-700 whitespace-pre-wrap">
                    {selectedConversation.admin_reason || '관리자 확인이 필요한 대화입니다.'}
                  </p>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => updateConversation({ resolved: true })}
                    className="flex-shrink-0 px-2 py-0.5 text-xs rounded border border-red-200 text-red-600 hover:bg-white"
                  >
                    확인 완료
                  </button>
                </div>
              )}
              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-2 bg-surface">
                {messages.length === 0 ? (
                  <p className="text-center text-xs text-text-tertiary py-6">메시지를 불러오는 중...</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={m.sender === 'user' ? 'flex justify-start' : 'flex flex-col items-end'}>
                      {m.sender === 'ai' && (
                        <span className="mb-0.5 inline-flex items-center gap-1 text-[10px] text-text-tertiary">
                          <Bot className="w-3 h-3" /> AI 상담원
                        </span>
                      )}
                      <div
                        className={cn(
                          'max-w-[85%] md:max-w-[70%] px-3 py-2 rounded-[var(--radius-md)] text-sm whitespace-pre-wrap break-words',
                          m.sender === 'admin' && 'bg-primary text-white rounded-br-sm',
                          m.sender === 'ai' && 'bg-primary-5 text-ink border border-primary/20 rounded-br-sm',
                          m.sender === 'user' && 'bg-surface-strong text-ink rounded-bl-sm'
                        )}
                      >
                        {m.body}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => { e.preventDefault(); handleSend(); }}
                className="flex items-center gap-2 p-3 border-t border-border flex-shrink-0"
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="답변을 입력하세요"
                  className="flex-1 px-3 py-2 border border-hairline rounded-full text-sm focus:outline-none focus:border-ink bg-canvas"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || sending}
                  className="w-10 h-10 rounded-full bg-primary text-white flex items-center justify-center disabled:opacity-40 hover:bg-primary-60 transition-colors flex-shrink-0"
                  aria-label="전송"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
