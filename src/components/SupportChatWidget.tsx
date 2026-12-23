'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Headphones, X, Send, Bot } from 'lucide-react';
import { createClient } from '@/lib/supabase';
import { SUPPORT_CHAT_OPEN_EVENT, mergeChatMessages } from '@/lib/support-chat';
import type { User } from '@supabase/supabase-js';

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender: 'user' | 'admin' | 'ai';
  body: string;
  created_at: string;
}

/** AI 답변을 기다리며 "답변 작성 중"을 보여주는 최대 시간 */
const AI_TYPING_TIMEOUT_MS = 60_000;

/**
 * 자체 실시간 고객센터 채팅 위젯 (전역 플로팅).
 * AI 상담원이 먼저 답하고(src/lib/support-ai), 관리자 판단이 필요한 건은 담당자가 이어서 답한다.
 * Supabase Realtime 으로 관리자 답변을 실시간 수신. 로그인 사용자 전용
 * (비로그인 시 로그인 안내 → /contact 폼 폴백 가능).
 */
export default function SupportChatWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [aiActive, setAiActive] = useState(false);
  const [awaitingSince, setAwaitingSince] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const supabaseRef = useRef(createClient());

  // 인증 상태
  useEffect(() => {
    const supabase = supabaseRef.current;
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setAuthChecked(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (!nextUser) {
        setConversationId(null);
        setMessages([]);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  // 외부 트리거(사이드바/푸터 "고객센터" 버튼)로 열기
  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener(SUPPORT_CHAT_OPEN_EVENT, handler);
    return () => window.removeEventListener(SUPPORT_CHAT_OPEN_EVENT, handler);
  }, []);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, []);

  const loadChat = useCallback(
    async (scroll = false) => {
      if (!user) return null;

      try {
        const res = await fetch('/api/chat', { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '채팅을 불러오지 못했습니다');

        const nextMessages = (data.messages as ChatMessage[]) ?? [];
        const convId = (data.conversation_id as string | null) ?? null;
        setConversationId(convId);
        setAiActive(data.ai_active === true);
        // 덮어쓰지 않고 합친다: 이 응답보다 먼저 실시간으로 받은 메시지가 사라졌다 다시 나타나지 않도록
        setMessages((prev) => {
          const base = prev.length > 0 && prev[0].conversation_id !== convId ? [] : prev;
          const merged = mergeChatMessages(base, nextMessages);
          if (merged !== prev) scrollToBottom();
          else if (scroll) scrollToBottom();
          return merged;
        });
        setErrorMessage('');
        return (data.conversation_id as string | null) ?? null;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '채팅을 불러오지 못했습니다');
        return null;
      }
    },
    [user, scrollToBottom]
  );

  // 대화방 확보 + 메시지 로드 + 실시간 구독 (열렸고 로그인된 경우)
  useEffect(() => {
    if (!open || !user) return;
    const supabase = supabaseRef.current;
    let disposed = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const convId = await loadChat(true);
      if (disposed || !convId) return;

      // 실시간 구독
      channel = supabase
        .channel(`cs_chat:${convId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'cs_chat_messages', filter: `conversation_id=eq.${convId}` },
          (payload) => {
            const m = payload.new as ChatMessage;
            setMessages((prev) => mergeChatMessages(prev, [m]));
            scrollToBottom();
          }
        )
        .subscribe();
    })();

    return () => {
      disposed = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [open, user, loadChat, scrollToBottom]);

  // 폴링 폴백 — 실시간 구독이 실패해도 관리자 답변을 수초 내 수신
  useEffect(() => {
    if (!open || !user || !conversationId) return;
    const t = setInterval(() => {
      loadChat();
    }, 3000);
    return () => clearInterval(t);
  }, [open, user, conversationId, loadChat]);

  // 상담원(AI·담당자) 답이 도착하거나 오래 걸리면 "답변 작성 중"을 내린다
  const lastSender = messages.at(-1)?.sender;
  useEffect(() => {
    if (awaitingSince === null) return;
    if (lastSender && lastSender !== 'user') {
      setAwaitingSince(null);
      return;
    }
    const t = setTimeout(() => setAwaitingSince(null), AI_TYPING_TIMEOUT_MS - (Date.now() - awaitingSince));
    return () => clearTimeout(t);
  }, [awaitingSince, lastSender]);
  const showTyping = awaitingSince !== null && lastSender === 'user';
  useEffect(() => {
    if (showTyping) scrollToBottom();
  }, [showTyping, scrollToBottom]);

  const handleSend = async () => {
    const body = input.trim();
    if (!body || !user || sending) return;
    setSending(true);
    setErrorMessage('');
    setInput('');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '메시지를 보내지 못했습니다');

      const message = data.message as ChatMessage;
      if (data.ai_active) setAwaitingSince(Date.now());
      setConversationId(data.conversation_id ?? message.conversation_id);
      setMessages((prev) => mergeChatMessages(prev, [message]));
      scrollToBottom();
    } catch (err) {
      setInput(body);
      setErrorMessage(err instanceof Error ? err.message : '메시지를 보내지 못했습니다');
    } finally {
      setSending(false);
    }
  };

  // 관리자 상담 화면은 그 자체가 채팅 화면이라 고객용 버튼이 전송 버튼을 가린다
  if (pathname?.startsWith('/admin/chat')) return null;

  return (
    <>
      {/* 플로팅 버튼 */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? '고객센터 채팅 닫기' : '고객센터 채팅 열기'}
        aria-expanded={open}
        className="fixed right-4 bottom-[calc(var(--mobile-bottom-nav-height)+var(--mobile-action-bar-height,0px)+var(--safe-area-bottom)+1rem)] md:bottom-6 z-50 w-14 h-14 rounded-full bg-primary text-white shadow-lg flex items-center justify-center hover:bg-primary-60 transition-colors"
      >
        {open ? <X className="w-6 h-6" /> : <Headphones className="w-6 h-6" />}
      </button>

      {/* 채팅 패널 */}
      {open && (
        <div role="dialog" aria-label="고객센터 채팅" className="fixed right-4 bottom-[calc(var(--mobile-bottom-nav-height)+var(--mobile-action-bar-height,0px)+var(--safe-area-bottom)+5.5rem)] md:bottom-24 z-50 w-[calc(100vw-2rem)] max-w-[360px] h-[480px] max-h-[calc(100dvh-var(--mobile-bottom-nav-height)-var(--mobile-action-bar-height,0px)-var(--safe-area-bottom)-var(--safe-area-top)-10.5rem)] md:max-h-[70vh] bg-white border border-hairline rounded-[var(--radius-lg)] shadow-xl flex flex-col overflow-hidden">
          {/* 헤더 */}
          <div className="flex items-center justify-between pl-4 pr-1.5 py-1 bg-primary text-white flex-shrink-0">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4" />
              <span className="text-sm font-semibold">고객센터</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="채팅 닫기"
              className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/15 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 본문 */}
          {!authChecked ? (
            <div className="flex-1 flex items-center justify-center text-sm text-muted">불러오는 중...</div>
          ) : !user ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm text-ink">실시간 상담은 로그인 후 이용할 수 있어요.</p>
              <Link
                href={`/login?redirect=${encodeURIComponent(pathname || '/shop')}`}
                className="inline-flex items-center justify-center min-h-11 px-5 bg-primary text-white text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-primary-60 transition-colors"
              >
                로그인하기
              </Link>
              <Link href="/contact" className="inline-flex items-center min-h-9 text-xs text-muted underline underline-offset-2 hover:text-ink">
                문의 양식으로 남기기
              </Link>
            </div>
          ) : (
            <>
              <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2 bg-surface">
                {messages.length === 0 ? (
                  <div className="py-6 text-center">
                    <p className="text-xs text-muted leading-relaxed break-keep px-2">
                      {aiActive
                        ? '무엇을 도와드릴까요? AI 상담원이 바로 답변드리고, 확인이 필요한 내용은 담당자가 이어서 안내드려요.'
                        : '무엇을 도와드릴까요? 메시지를 남겨 주시면 순서대로 답변드립니다.'}
                    </p>
                    {errorMessage && (
                      <p role="alert" className="mt-2 text-xs text-error">{errorMessage}</p>
                    )}
                  </div>
                ) : (
                  <>
                    {messages.map((m, i) => (
                      <div
                        key={m.id}
                        className={m.sender === 'user' ? 'flex justify-end' : 'flex flex-col items-start'}
                      >
                        {m.sender !== 'user' && messages[i - 1]?.sender !== m.sender && (
                          <span className="mb-0.5 ml-1 inline-flex items-center gap-1 text-[11px] text-muted">
                            {m.sender === 'ai' ? (
                              <>
                                <Bot className="w-3 h-3" /> AI 상담원
                              </>
                            ) : (
                              '담당자'
                            )}
                          </span>
                        )}
                        <div
                          className={
                            'max-w-[78%] px-3 py-2 rounded-[var(--radius-md)] text-sm whitespace-pre-wrap break-words ' +
                            (m.sender === 'user'
                              ? 'bg-primary text-white rounded-br-sm'
                              : 'bg-surface-strong text-ink rounded-bl-sm')
                          }
                        >
                          {m.body}
                        </div>
                      </div>
                    ))}
                    {showTyping && (
                      <div className="flex justify-start" aria-live="polite">
                        <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-md)] rounded-bl-sm bg-surface-strong text-xs text-muted">
                          <Bot className="w-3.5 h-3.5" />
                          답변을 작성하고 있어요
                          <span className="inline-flex gap-0.5">
                            <span className="w-1 h-1 rounded-full bg-muted animate-bounce [animation-delay:-0.2s]" />
                            <span className="w-1 h-1 rounded-full bg-muted animate-bounce [animation-delay:-0.1s]" />
                            <span className="w-1 h-1 rounded-full bg-muted animate-bounce" />
                          </span>
                        </div>
                      </div>
                    )}
                    {errorMessage && (
                      <p role="alert" className="text-center text-xs text-error">{errorMessage}</p>
                    )}
                  </>
                )}
              </div>

              {/* 입력 */}
              <form
                onSubmit={(e) => { e.preventDefault(); handleSend(); }}
                className="flex items-center gap-2 p-2.5 border-t border-hairline flex-shrink-0"
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="메시지를 입력하세요"
                  aria-label="메시지"
                  maxLength={2000}
                  className="flex-1 min-w-0 h-10 px-4 border border-hairline rounded-full text-sm focus:outline-none focus:border-ink bg-canvas"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || sending}
                  className="w-10 h-10 rounded-full bg-primary text-white flex items-center justify-center disabled:opacity-40 hover:bg-primary-60 transition-colors flex-shrink-0"
                  aria-label="메시지 보내기"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}
