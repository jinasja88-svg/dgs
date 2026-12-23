import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminHeader, Empty, EventRow, Panel, PersonLine } from '@/components/admin/ActivityBits';
import {
  ACTIVITY_LABEL,
  ACTIVITY_TYPES,
  ALL_TIME_TYPES,
  WINDOW_DAYS,
  countByDetail,
  countByUser,
  formatKst,
  isActivityType,
  isKstDate,
  loadEvents,
  loadPeople,
  requireAdminPage,
  type ActivityEvent,
  type ActivityType,
} from '@/lib/admin/activity';

export const metadata = { title: '이용 현황' };

const LIMIT = 500;

export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  await requireAdminPage();
  const { type } = await params;
  if (!isActivityType(type)) notFound();
  const { date: rawDate } = await searchParams;
  const date = isKstDate(rawDate) ? rawDate : undefined;

  const events = await loadEvents(type, { date, limit: LIMIT });
  const people = await loadPeople(events.map((e) => e.userId).filter((x): x is string => !!x));

  const sub =
    type === 'logins'
      ? `${date ? '이날' : `최근 ${WINDOW_DAYS}일`} 마지막으로 로그인한 회원 (로그인할 때마다 남기는 기록은 없습니다)`
      : type === 'ai'
        ? '하루 단위 합계 (이미지 검색 · 상세페이지 생성)'
        : date
          ? '이날 하루의 기록'
          : ALL_TIME_TYPES.includes(type)
            ? '전체 기간 · 최근 가입 순'
            : `최근 ${WINDOW_DAYS}일`;

  return (
    <div className="mx-auto max-w-[1160px]">
      <AdminHeader
        title={`${ACTIVITY_LABEL[type]}${date ? ` · ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일` : ''}`}
        sub={sub}
      />

      <nav aria-label="내역 종류" className="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-1.5">
          {ACTIVITY_TYPES.map((t) => (
            <Link
              key={t}
              href={`/admin/activity/${t}${date ? `?date=${date}` : ''}`}
              aria-current={t === type ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
                t === type ? 'border-primary bg-primary text-white' : 'border-hairline bg-white text-text-secondary hover:border-primary'
              }`}
            >
              {ACTIVITY_LABEL[t]}
            </Link>
          ))}
          {date && (
            <Link href={`/admin/activity/${type}`} className="whitespace-nowrap rounded-full border border-border-strong bg-white px-3 py-1.5 text-sm text-text-secondary">
              날짜 해제 ✕
            </Link>
          )}
        </div>
      </nav>

      {events.length === 0 ? (
        <Panel>
          <Empty>기록이 없습니다.</Empty>
        </Panel>
      ) : type === 'users' || type === 'logins' ? (
        <PeopleList type={type} events={events} people={people} />
      ) : (
        <EventList type={type} events={events} people={people} />
      )}
    </div>
  );
}

type People = Awaited<ReturnType<typeof loadPeople>>;

function PeopleList({ type, events, people }: { type: 'users' | 'logins'; events: ActivityEvent[]; people: People }) {
  return (
    <Panel title={`${events.length.toLocaleString('ko-KR')}명${events.length >= LIMIT ? ` (최근 ${LIMIT}명)` : ''}`}>
      <ul className="divide-y divide-hairline-soft">
        {events.map((e) => {
          const p = e.userId ? people.get(e.userId) : undefined;
          return (
            <li key={e.userId} className="flex items-center justify-between gap-3 py-2.5">
              <PersonLine person={p} userId={e.userId} />
              <span className="shrink-0 text-right text-[11px] leading-tight text-text-tertiary">
                {type === 'users' ? (
                  <>
                    가입 {formatKst(p?.created_at, true)}
                    <br />
                    최근 로그인 {formatKst(p?.last_sign_in_at, true)}
                  </>
                ) : (
                  <>
                    로그인
                    <br />
                    <span className="tabular-nums">{formatKst(e.at)}</span>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function EventList({ type, events, people }: { type: ActivityType; events: ActivityEvent[]; people: People }) {
  // AI 는 하루 합계 한 줄이므로 횟수를 더한다
  const byUser = countByUser(events, type === 'ai' ? (e) => Number(/(\d+)회/.exec(e.detail)?.[1] ?? 1) : undefined);
  const unit = type === 'ai' || type === 'searches' ? '회' : type === 'wishlist' ? '개' : '건';
  const top = type === 'searches' || type === 'wishlist' ? countByDetail(events) : [];

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`회원별 (${byUser.length}명)`} className="lg:!mb-4">
          <ul className="max-h-[420px] divide-y divide-hairline-soft overflow-y-auto">
            {byUser.map((u) => (
              <li key={u.userId} className="flex items-center justify-between gap-3 py-2.5">
                <PersonLine person={people.get(u.userId)} userId={u.userId} />
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums text-text-primary">
                    {u.count.toLocaleString('ko-KR')}
                    {unit}
                  </span>
                  <span className="block text-[11px] text-text-tertiary">최근 {formatKst(u.last)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        {top.length > 0 && (
          <Panel title={type === 'searches' ? '많이 찾은 검색어' : '많이 찜한 상품'}>
            <ul className="space-y-2">
              {top.slice(0, 12).map((r) => (
                <li key={r.label} className="text-sm">
                  <div className="mb-0.5 flex justify-between gap-2">
                    <span className="truncate text-text-primary">{r.label}</span>
                    <span className="tabular-nums text-text-secondary">{r.count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-strong">
                    <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.count / top[0].count) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <Panel title={`전체 내역 (${events.length >= LIMIT ? `최근 ${LIMIT}건` : `${events.length}건`})`}>
        <ul className="divide-y divide-hairline-soft">
          {events.map((e, i) => (
            <EventRow key={i} e={e} person={e.userId ? people.get(e.userId) : undefined} clamp={type === 'support'} />
          ))}
        </ul>
      </Panel>
    </>
  );
}
