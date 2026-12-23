'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Eye, EyeOff, AlertTriangle, Bot } from 'lucide-react';
import { cn } from '@/lib/utils';
import { announceAdminUnseen } from '@/lib/use-admin-unseen';

interface ConversationRow {
  id: string;
  user_id: string;
  last_message: string | null;
  last_message_at: string | null;
  last_sender: 'user' | 'admin' | 'ai' | null;
  message_count: number;
  ai_enabled: boolean;
  ai_paused: boolean;
  needs_admin: boolean;
  admin_reason: string | null;
  seen: boolean;
  created_at: string;
  profile: { name: string | null; email: string | null };
}

interface Summary {
  total: number;
  unseen: number;
  needs_admin: number;
}

type Filter = 'unseen' | 'needs_admin' | 'all';

const POLL_MS = 10_000;
const SENDER_LABEL = { user: '고객', ai: 'AI', admin: '담당자' } as const;

function relativeTime(iso: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - Date.parse(iso);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour}시간 전`;
  const day = Math.floor(hour / 24);
  if (day < 7) return `${day}일 전`;
  return new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' }).format(new Date(iso));
}

/**
 * 관리자 상담 내역: 모든 고객 상담 대화를 한 목록으로.
 * 안본 대화(새 고객·AI 메시지가 온 대화)가 위로 오고, 누르면 실시간 상담 화면에서 열리며 봤음이 된다.
 */
export default function AdminConsultationsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<ConversationRow[]>([]);
  const [summary, setSummary] = useState<Summary>({ total: 0, unseen: 0, needs_admin: 0 });
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/chat', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setRows(data.conversations ?? []);
      if (data.summary) {
        setSummary(data.summary);
        announceAdminUnseen(data.summary.unseen);
      }
    } catch {
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const setSeen = async (id: string, seen: boolean) => {
    setBusyId(id);
    // 바로 반영하고 서버 응답 뒤 다시 불러온다
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, seen } : r)));
    setSummary((s) => ({ ...s, unseen: Math.max(0, s.unseen + (seen ? -1 : 1)) }));
    try {
      await fetch('/api/admin/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: id, seen }),
      });
    } finally {
      setBusyId(null);
      load();
    }
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'unseen' && r.seen) return false;
      if (filter === 'needs_admin' && !r.needs_admin) return false;
      if (!q) return true;
      return [r.profile.name, r.profile.email, r.last_message, r.admin_reason]
        .some((v) => v?.toLowerCase().includes(q));
    });
  }, [rows, filter, query]);

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: '전체', count: summary.total },
    { key: 'unseen', label: '안 본 대화', count: summary.unseen },
    { key: 'needs_admin', label: '확인 필요', count: summary.needs_admin },
  ];

  return (
    <div className="max-w-4xl">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-text-primary">상담 내역</h1>
        <p className="text-sm text-text-secondary mt-1">
          고객 상담 대화 전체 목록입니다. 새 메시지가 온 대화는 &lsquo;안 봄&rsquo;으로 바뀌어 맨 위에 올라옵니다.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={cn(
                'inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 rounded-full text-sm whitespace-nowrap border transition-colors',
                filter === f.key
                  ? 'bg-text-primary text-white border-text-primary'
                  : 'bg-white text-text-secondary border-border hover:border-text-secondary'
              )}
            >
              {f.label}
              <span
                className={cn(
                  'min-w-5 px-1.5 rounded-full text-[11px] font-semibold',
                  f.key === 'unseen' && f.count > 0
                    ? 'bg-primary text-white'
                    : filter === f.key
                      ? 'bg-white/20'
                      : 'bg-surface-soft'
                )}
              >
                {f.count}
              </span>
            </button>
          ))}
        </div>
        <label className="relative sm:ml-auto sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="이름·이메일·내용 검색"
            aria-label="상담 검색"
            className="w-full pl-9 pr-3 py-2 rounded-full border border-border bg-white text-sm focus:outline-none focus:border-text-primary"
          />
        </label>
      </div>

      {!loaded ? (
        <p className="text-center text-sm text-text-tertiary py-16">불러오는 중...</p>
      ) : !visible.length ? (
        <p className="text-center text-sm text-text-tertiary py-16">
          {filter === 'unseen' ? '안 본 대화가 없습니다.' : filter === 'needs_admin' ? '확인이 필요한 대화가 없습니다.' : '상담 대화가 없습니다.'}
        </p>
      ) : (
        <ul className="bg-white rounded-[var(--radius-lg)] shadow-card divide-y divide-border-light overflow-hidden">
          {visible.map((r) => {
            const name = r.profile.name || r.profile.email?.split('@')[0] || '고객';
            return (
              <li key={r.id} className={cn('flex items-stretch', !r.seen && 'bg-primary-5/40')}>
                <button
                  type="button"
                  onClick={() => router.push(`/admin/chat?c=${r.id}`)}
                  className="flex-1 min-w-0 text-left px-4 py-3.5 hover:bg-surface-soft transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden
                      className={cn('w-2 h-2 rounded-full flex-shrink-0', r.seen ? 'bg-transparent' : 'bg-primary')}
                    />
                    <span className={cn('truncate text-sm', r.seen ? 'text-text-primary' : 'font-bold text-text-primary')}>
                      {name}
                    </span>
                    {r.profile.email && (
                      <span className="hidden sm:inline truncate text-xs text-text-tertiary">{r.profile.email}</span>
                    )}
                    <span className="ml-auto flex-shrink-0 text-xs text-text-tertiary">{relativeTime(r.last_message_at)}</span>
                  </div>

                  <p className={cn('mt-1 pl-4 text-sm truncate', r.seen ? 'text-text-secondary' : 'text-text-primary')}>
                    {r.last_sender && (
                      <span className="text-text-tertiary">{SENDER_LABEL[r.last_sender]}: </span>
                    )}
                    {r.last_message}
                  </p>

                  <div className="mt-1.5 pl-4 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded font-semibold',
                        r.seen ? 'bg-surface-soft text-text-tertiary' : 'bg-primary text-white'
                      )}
                    >
                      {r.seen ? '봤음' : '안 봄'}
                    </span>
                    {r.needs_admin && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-error/10 text-error font-semibold">
                        <AlertTriangle className="w-3 h-3" /> 확인 필요
                      </span>
                    )}
                    {!r.ai_enabled ? (
                      <span className="px-1.5 py-0.5 rounded bg-surface-soft text-text-secondary">AI 꺼짐</span>
                    ) : r.ai_paused ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-surface-soft text-text-secondary">
                        <Bot className="w-3 h-3" /> 담당자 응대 중
                      </span>
                    ) : null}
                    <span className="text-text-tertiary">메시지 {r.message_count}개</span>
                  </div>
                  {r.needs_admin && r.admin_reason && (
                    <p className="mt-1.5 pl-4 text-xs text-error line-clamp-2">{r.admin_reason}</p>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setSeen(r.id, !r.seen)}
                  disabled={busyId === r.id}
                  aria-label={r.seen ? '안 봄으로 표시' : '봤음으로 표시'}
                  title={r.seen ? '안 봄으로 표시' : '봤음으로 표시'}
                  className="flex-shrink-0 w-12 flex items-center justify-center border-l border-border-light text-text-tertiary hover:text-text-primary hover:bg-surface-soft disabled:opacity-40 transition-colors"
                >
                  {r.seen ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
