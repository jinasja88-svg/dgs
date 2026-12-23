'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bot, ChevronDown, MessageSquare, MessagesSquare, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  formatDate,
  getCSInquiryCategoryLabel,
  getCSInquiryStatusLabel,
  getCSReturnReasonLabel,
  getCSReturnStatusLabel,
  getCSReturnTypeLabel,
} from '@/lib/utils';
import type { SupportHistory } from '@/lib/support-history';
import type { CSInquiryCategory, CSInquiryStatus, CSReturnReason, CSReturnStatus, CSReturnType } from '@/types';

type Tab = 'chat' | 'inquiries' | 'returns';

const timeFmt = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
const dayFmt = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' });

function StatusPill({ label, tone }: { label: string; tone: 'done' | 'progress' | 'muted' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap',
        tone === 'done' && 'bg-success-5 text-success-60',
        tone === 'progress' && 'bg-primary-5 text-primary-active',
        tone === 'muted' && 'bg-surface-strong text-text-secondary'
      )}
    >
      {label}
    </span>
  );
}

/**
 * 계정 한 개의 상담·문의 이력. 마이페이지(본인)와 관리자 사용자 관리(계정별)에서 같이 쓴다.
 * mode='admin' 이면 관리자 메모·확인 요청 사유를 보여 주고, 고객 화면 링크는 숨긴다.
 */
export default function SupportHistoryView({ data, mode }: { data: SupportHistory; mode: 'user' | 'admin' }) {
  const [tab, setTab] = useState<Tab>('chat');
  const tabs: { key: Tab; label: string; count: number; icon: typeof MessageSquare }[] = [
    { key: 'chat', label: '채팅 상담', count: data.chat.filter((m) => m.sender === 'user').length, icon: MessagesSquare },
    { key: 'inquiries', label: '1:1 문의', count: data.inquiries.length, icon: MessageSquare },
    { key: 'returns', label: '반품·교환', count: data.returns.length, icon: RotateCcw },
  ];

  return (
    <div>
      <div role="tablist" aria-label="상담·문의 종류" className="flex gap-1 border-b border-border mb-5 overflow-x-auto overflow-y-hidden scrollbar-hide">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 min-h-11 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors',
              tab === t.key
                ? 'border-primary text-text-primary font-semibold'
                : 'border-transparent text-text-secondary hover:text-text-primary'
            )}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
            <span className="text-xs text-text-tertiary">{t.count}</span>
          </button>
        ))}
      </div>

      {tab === 'chat' && <ChatHistory data={data} mode={mode} />}
      {tab === 'inquiries' && <InquiryHistory data={data} mode={mode} />}
      {tab === 'returns' && <ReturnHistory data={data} mode={mode} />}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-center text-sm text-text-tertiary py-16">{text}</p>;
}

function ChatHistory({ data, mode }: { data: SupportHistory; mode: 'user' | 'admin' }) {
  const pending = mode === 'admin' ? data.conversations?.find((c) => c.needs_admin) : undefined;
  if (!data.chat.length) return <Empty text="채팅 상담 내역이 없습니다." />;

  // 날짜별로 묶기 (한국 시간 기준)
  const groups: { day: string; messages: SupportHistory['chat'] }[] = [];
  for (const m of data.chat) {
    const day = dayFmt.format(new Date(m.created_at));
    const last = groups.at(-1);
    if (last?.day === day) last.messages.push(m);
    else groups.push({ day, messages: [m] });
  }

  return (
    <div className="space-y-6">
      {pending && (
        <div className="rounded-[var(--radius-md)] border border-error/30 bg-error/5 px-4 py-3 text-sm">
          <span className="font-semibold text-error">확인 필요</span>
          {pending.admin_reason && <span className="ml-2 text-text-primary">{pending.admin_reason}</span>}
          <Link href={`/admin/chat?c=${pending.id}`} className="ml-2 underline text-text-secondary">
            상담 화면에서 답하기
          </Link>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.day}>
          <p className="text-center text-xs text-text-tertiary mb-3">{g.day}</p>
          <div className="space-y-2">
            {g.messages.map((m, i) => {
              const mine = m.sender === 'user';
              const showLabel = !mine && g.messages[i - 1]?.sender !== m.sender;
              return (
                <div key={m.id} className={mine ? 'flex flex-col items-end' : 'flex flex-col items-start'}>
                  {showLabel && (
                    <span className="mb-0.5 ml-1 inline-flex items-center gap-1 text-[11px] text-text-tertiary">
                      {m.sender === 'ai' ? (
                        <>
                          <Bot className="w-3 h-3" /> AI 상담원
                        </>
                      ) : (
                        '담당자'
                      )}
                    </span>
                  )}
                  <div className={cn('flex items-end gap-1.5 max-w-[85%]', mine && 'flex-row-reverse')}>
                    <div
                      className={cn(
                        'px-3 py-2 rounded-[var(--radius-md)] text-sm whitespace-pre-wrap break-words',
                        mine ? 'bg-primary text-white rounded-br-sm' : 'bg-surface-strong text-text-primary rounded-bl-sm'
                      )}
                    >
                      {m.body}
                    </div>
                    <span className="text-[10px] text-text-tertiary whitespace-nowrap pb-0.5">
                      {timeFmt.format(new Date(m.created_at))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function InquiryHistory({ data, mode }: { data: SupportHistory; mode: 'user' | 'admin' }) {
  if (!data.inquiries.length) return <Empty text="1:1 문의 내역이 없습니다." />;
  return (
    <div className="space-y-3">
      {data.inquiries.map((q) => {
        const status = q.status as CSInquiryStatus;
        return (
          <details key={q.id} className="group bg-white border border-border rounded-[var(--radius-lg)] p-4">
            <summary className="flex items-start justify-between gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <div className="min-w-0">
                <p className="text-xs text-text-tertiary mb-1">
                  {getCSInquiryCategoryLabel(q.category as CSInquiryCategory)}
                  {q.order_number && ` · 주문 ${q.order_number}`}
                </p>
                <p className="font-medium text-text-primary truncate">{q.title}</p>
                <p className="text-xs text-text-tertiary mt-1">{formatDate(q.created_at)}</p>
              </div>
              <span className="flex items-center gap-1.5 flex-shrink-0">
                <StatusPill
                  label={getCSInquiryStatusLabel(status)}
                  tone={status === 'answered' || status === 'closed' ? 'done' : 'progress'}
                />
                <ChevronDown className="w-4 h-4 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden="true" />
              </span>
            </summary>
            <div className="mt-3 pt-3 border-t border-border-light space-y-3 text-sm">
              <p className="whitespace-pre-wrap break-words text-text-primary">{q.content}</p>
              {q.admin_reply ? (
                <div className="rounded-[var(--radius-md)] bg-surface-soft px-3 py-2">
                  <p className="text-xs text-text-tertiary mb-1">
                    답변{q.admin_replied_at && ` · ${formatDate(q.admin_replied_at)}`}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-text-primary">{q.admin_reply}</p>
                </div>
              ) : (
                <p className="text-xs text-text-tertiary">아직 답변이 없습니다.</p>
              )}
              {mode === 'user' && (
                <Link href={`/mypage/inquiries/${q.id}`} className="inline-flex items-center min-h-9 text-xs text-text-secondary underline">
                  문의 상세 보기
                </Link>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function ReturnHistory({ data, mode }: { data: SupportHistory; mode: 'user' | 'admin' }) {
  if (!data.returns.length) return <Empty text="반품·교환 신청 내역이 없습니다." />;
  return (
    <div className="space-y-3">
      {data.returns.map((r) => {
        const status = r.status as CSReturnStatus;
        return (
          <details key={r.id} className="group bg-white border border-border rounded-[var(--radius-lg)] p-4">
            <summary className="flex items-start justify-between gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <div className="min-w-0">
                <p className="text-xs text-text-tertiary mb-1">
                  {getCSReturnTypeLabel(r.return_type as CSReturnType)}
                  {r.order_number && ` · 주문 ${r.order_number}`}
                </p>
                <p className="font-medium text-text-primary">{getCSReturnReasonLabel(r.reason as CSReturnReason)}</p>
                <p className="text-xs text-text-tertiary mt-1">{formatDate(r.created_at)}</p>
              </div>
              <span className="flex items-center gap-1.5 flex-shrink-0">
                <StatusPill
                  label={getCSReturnStatusLabel(status)}
                  tone={status === 'completed' || status === 'approved' ? 'done' : status === 'rejected' ? 'muted' : 'progress'}
                />
                <ChevronDown className="w-4 h-4 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden="true" />
              </span>
            </summary>
            <div className="mt-3 pt-3 border-t border-border-light space-y-2 text-sm">
              <p className="whitespace-pre-wrap break-words text-text-primary">{r.detail}</p>
              {r.refund_amount != null && (
                <p className="text-text-secondary">환불 금액 {r.refund_amount.toLocaleString('ko-KR')}원</p>
              )}
              {mode === 'admin' && r.admin_note && (
                <p className="rounded-[var(--radius-md)] bg-surface-soft px-3 py-2 text-text-secondary">
                  관리자 메모: {r.admin_note}
                </p>
              )}
              {mode === 'user' && (
                <Link href={`/mypage/returns/${r.id}`} className="inline-flex items-center min-h-9 text-xs text-text-secondary underline">
                  신청 상세 보기
                </Link>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}
