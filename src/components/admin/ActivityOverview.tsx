import Link from 'next/link';
import { Users, LogIn, Search, Heart, Package, MessageCircle, Sparkles, ChevronRight } from 'lucide-react';
import { Panel } from '@/components/admin/ActivityBits';
import { WINDOW_DAYS, type ActivityType, type DailyRow, type Overview } from '@/lib/admin/activity';

/** 대시보드 맨 위: 최근 30일 이용 현황. 숫자·막대를 누르면 누가 언제 무엇을 했는지 상세 내역으로 */
export function ActivityOverview({ o }: { o: Overview }) {
  const recent = o.daily.slice(-14);
  const won = (n: number) => (n >= 10000 ? `${Math.round(n / 10000).toLocaleString('ko-KR')}만원` : `${n.toLocaleString('ko-KR')}원`);

  const cards: Array<{ type: ActivityType; label: string; value: number; unit: string; sub: string; icon: React.ReactNode }> = [
    { type: 'users', label: '전체 회원', value: o.totalUsers, unit: '명', sub: `신규 ${o.newUsers}명 · 사업자 ${o.businessUsers}명`, icon: <Users className="h-4 w-4" /> },
    { type: 'logins', label: `${WINDOW_DAYS}일 접속 회원`, value: o.activeUsers, unit: '명', sub: '마지막 로그인 기준', icon: <LogIn className="h-4 w-4" /> },
    { type: 'searches', label: `${WINDOW_DAYS}일 상품 검색`, value: o.searches, unit: '회', sub: `${o.searchers}명이 검색`, icon: <Search className="h-4 w-4" /> },
    { type: 'orders', label: `${WINDOW_DAYS}일 소싱 주문`, value: o.orders, unit: '건', sub: `결제 ${o.paidOrders}건 · ${won(o.orderAmount)}`, icon: <Package className="h-4 w-4" /> },
    { type: 'wishlist', label: `${WINDOW_DAYS}일 찜`, value: o.wishlist, unit: '개', sub: '찜한 상품', icon: <Heart className="h-4 w-4" /> },
    { type: 'support', label: `${WINDOW_DAYS}일 상담·문의`, value: o.support, unit: '건', sub: o.needsAdmin ? `관리자 확인 필요 ${o.needsAdmin}건` : '채팅·1:1 문의·반품', icon: <MessageCircle className="h-4 w-4" /> },
    { type: 'ai', label: `${WINDOW_DAYS}일 AI·이미지 검색`, value: o.aiCalls, unit: '회', sub: `${o.aiUsers}명이 이용`, icon: <Sparkles className="h-4 w-4" /> },
  ];

  return (
    <section aria-labelledby="activity-title" className="space-y-4">
      <div>
        <h2 id="activity-title" className="text-lg font-bold text-text-primary">이용 현황</h2>
        <p className="mt-0.5 text-xs text-text-tertiary sm:text-sm">최근 {WINDOW_DAYS}일 · 숫자를 누르면 누가 언제 무엇을 했는지 볼 수 있습니다</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Link
            key={c.type}
            href={`/admin/activity/${c.type}`}
            className="group min-w-0 rounded-[var(--radius-lg)] bg-white p-3.5 shadow-card ring-1 ring-transparent transition hover:ring-primary sm:p-4"
          >
            <div className="mb-2 flex items-center justify-between gap-2 text-text-tertiary">
              <span className="truncate text-xs">{c.label}</span>
              <span className="shrink-0 text-primary">{c.icon}</span>
            </div>
            <p className="flex items-center gap-0.5 text-xl font-bold tabular-nums text-text-primary sm:text-2xl">
              {c.value.toLocaleString('ko-KR')}
              <span className="text-sm font-medium text-text-tertiary">{c.unit}</span>
              <ChevronRight className="ml-auto h-4 w-4 text-text-disabled group-hover:text-primary" aria-hidden="true" />
            </p>
            <p className="mt-0.5 truncate text-[11px] text-text-tertiary sm:text-xs">{c.sub}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="일별 상품 검색 (14일)" className="!mb-0">
          <BarChart days={recent} valueKey="searches" type="searches" color="bg-primary" />
        </Panel>
        <Panel title="일별 소싱 주문 (14일)" className="!mb-0">
          <BarChart days={recent} valueKey="orders" type="orders" color="bg-info" />
        </Panel>
        <Panel title="일별 신규 가입 (14일)" className="!mb-0">
          <BarChart days={recent} valueKey="signups" type="users" color="bg-success" />
        </Panel>
      </div>
    </section>
  );
}

/** 막대를 누르면 그날 하루의 상세 내역으로 */
function BarChart({ days, valueKey, type, color }: { days: DailyRow[]; valueKey: 'searches' | 'orders' | 'signups'; type: ActivityType; color: string }) {
  const max = Math.max(...days.map((d) => d[valueKey]), 1);
  const total = days.reduce((s, d) => s + d[valueKey], 0);
  if (total === 0) return <p className="py-8 text-center text-sm text-text-tertiary">최근 14일 동안 기록이 없습니다.</p>;
  return (
    <div className="flex h-32 items-end gap-[3px] sm:gap-1">
      {days.map((d, i) => {
        const val = d[valueKey];
        const height = Math.round((val / max) * 100);
        const [, m, day] = d.date.split('-');
        return (
          <Link
            key={d.date}
            href={`/admin/activity/${type}?date=${d.date}`}
            aria-label={`${Number(m)}월 ${Number(day)}일 ${val}건`}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
          >
            <span className="text-[10px] tabular-nums text-text-secondary">{val > 0 ? val : ''}</span>
            <span className="flex w-full flex-1 items-end">
              <span className={`block w-full rounded-sm ${color} group-hover:opacity-80`} style={{ height: `${val > 0 ? Math.max(height, 4) : 0}%` }} />
            </span>
            <span className="whitespace-nowrap text-center text-[10px] tabular-nums text-text-tertiary">
              {i === 0 || day === '01' ? `${Number(m)}/` : ''}
              {Number(day)}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export function ActivityOverviewSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="h-6 w-28 animate-pulse rounded bg-surface-strong" />
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="h-[92px] animate-pulse rounded-[var(--radius-lg)] bg-white shadow-card" />
        ))}
      </div>
    </div>
  );
}
