import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PROVIDER_LABEL, formatKst, type ActivityEvent, type Person } from '@/lib/admin/activity';

// 관리자 이용 현황 화면의 공통 조각 (서버 컴포넌트에서 그대로 쓴다)

function Tag({ tone, children }: { tone: 'gray' | 'pink' | 'green' | 'blue' | 'amber'; children: React.ReactNode }) {
  const cls = {
    gray: 'bg-surface-strong text-text-secondary',
    pink: 'bg-primary-5 text-primary-active',
    green: 'bg-success-5 text-success-60',
    blue: 'bg-info-5 text-info-60',
    amber: 'bg-warning-5 text-warning-60',
  }[tone];
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-4 ${cls}`}>
      {children}
    </span>
  );
}

export function PersonTags({ person }: { person: Person | null | undefined }) {
  if (!person) return <Tag tone="gray">탈퇴/알 수 없음</Tag>;
  return (
    <>
      {person.role === 'admin' && <Tag tone="pink">관리자</Tag>}
      {person.deleted && <Tag tone="gray">탈퇴</Tag>}
      {person.company && <Tag tone="blue">사업자</Tag>}
    </>
  );
}

/** 사람 한 줄: 이름(또는 메일) · 로그인 수단 · 회사. 누르면 회원 상세로 */
export function PersonLine({ person, userId }: { person: Person | null | undefined; userId: string | null }) {
  const name = person?.name || person?.email || '알 수 없는 회원';
  const provider = person?.provider ? `${PROVIDER_LABEL[person.provider] ?? person.provider}` : null;
  const body = (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate font-medium text-text-primary">{name}</span>
        <PersonTags person={person} />
      </span>
      <span className="truncate text-xs text-text-tertiary">
        {provider && <span>{provider}</span>}
        {person?.email && (person.name || provider) ? <span>{provider ? ' · ' : ''}{person.email}</span> : null}
        {person?.company ? <span className="text-text-secondary"> · {person.company}</span> : null}
      </span>
    </span>
  );
  if (!userId || !person) return body;
  return (
    <Link href={`/admin/users/${userId}`} className="min-w-0 hover:underline">
      {body}
    </Link>
  );
}

export function AdminHeader({ title, sub, back = '/admin', backLabel }: { title: string; sub?: string; back?: string | null; backLabel?: string }) {
  return (
    <div className="mb-5 md:mb-6">
      {back && (
        <Link href={back} className="mb-1 inline-flex min-h-10 items-center gap-1 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {backLabel ?? (back === '/admin' ? '대시보드' : '뒤로')}
        </Link>
      )}
      <h1 className="text-xl font-bold text-text-primary md:text-2xl">{title}</h1>
      {sub && <p className="mt-1 text-sm text-text-secondary">{sub}</p>}
    </div>
  );
}

export function Panel({ title, right, children, className = '' }: { title?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`mb-4 min-w-0 rounded-[var(--radius-lg)] bg-white p-4 shadow-card md:p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold text-text-primary md:text-base">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-text-tertiary">{children}</p>;
}

/** 내역 한 줄: 무엇 · 부가정보 · 언제, 아래에 누가 */
export function EventRow({ e, person, hidePerson = false, clamp = false }: { e: ActivityEvent; person?: Person; hidePerson?: boolean; clamp?: boolean }) {
  const detail = <span className={`block text-sm text-text-primary ${clamp ? 'line-clamp-2 break-all' : 'truncate'}`}>{e.detail || '-'}</span>;
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {e.href ? (
            <Link href={e.href} className="block min-w-0 hover:underline">
              {detail}
            </Link>
          ) : (
            detail
          )}
          {e.meta && <p className="truncate text-[11px] text-text-tertiary">{e.meta}</p>}
        </div>
        <time dateTime={e.at} className="shrink-0 text-[11px] tabular-nums text-text-tertiary">
          {formatKst(e.at)}
        </time>
      </div>
      {!hidePerson && (
        <div className="mt-1 text-sm">
          <PersonLine person={person} userId={e.userId} />
        </div>
      )}
    </li>
  );
}
