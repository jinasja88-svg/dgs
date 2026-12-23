import Link from 'next/link';
import { AdminHeader, Empty, Panel, PersonLine } from '@/components/admin/ActivityBits';
import { PROVIDER_LABEL, formatKst, loadPeople, requireAdminPage } from '@/lib/admin/activity';

export const metadata = { title: '사용자' };

const FILTERS = [
  { key: 'all', label: '전체' },
  { key: 'business', label: '사업자' },
  { key: 'admin', label: '관리자' },
  { key: 'google', label: '구글' },
  { key: 'kakao', label: '카카오' },
  { key: 'apple', label: '애플' },
  { key: 'email', label: '이메일' },
] as const;

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  await requireAdminPage();
  const { q: rawQ, f: rawF } = await searchParams;
  const q = (rawQ ?? '').trim().toLowerCase().slice(0, 100);
  const f = FILTERS.some((x) => x.key === rawF) ? (rawF as (typeof FILTERS)[number]['key']) : 'all';

  const all = Array.from((await loadPeople()).values())
    .filter((p) => !p.deleted)
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  const people = all.filter((p) => {
    if (f === 'business' && !p.company) return false;
    if (f === 'admin' && p.role !== 'admin') return false;
    if (f in PROVIDER_LABEL && p.provider !== f) return false;
    if (!q) return true;
    return [p.name, p.email, p.company].some((v) => v?.toLowerCase().includes(q));
  });

  const href = (key: string) => {
    const sp = new URLSearchParams();
    if (key !== 'all') sp.set('f', key);
    if (q) sp.set('q', q);
    const s = sp.toString();
    return `/admin/users${s ? `?${s}` : ''}`;
  };

  return (
    <div className="mx-auto max-w-[1160px]">
      <AdminHeader title="사용자" sub={`전체 ${all.length.toLocaleString('ko-KR')}명 · 이름을 누르면 주문·검색·찜·상담 이력을 볼 수 있습니다`} />

      <form action="/admin/users" className="mb-3 flex gap-2">
        {f !== 'all' && <input type="hidden" name="f" value={f} />}
        <input
          type="search"
          name="q"
          defaultValue={rawQ ?? ''}
          placeholder="이름 · 이메일 · 회사명"
          className="min-w-0 flex-1 rounded-[var(--radius-md)] border border-hairline bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
        <button type="submit" className="shrink-0 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-white">
          검색
        </button>
      </form>

      <nav aria-label="회원 구분" className="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-1.5">
          {FILTERS.map((x) => (
            <Link
              key={x.key}
              href={href(x.key)}
              aria-current={x.key === f ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
                x.key === f ? 'border-primary bg-primary text-white' : 'border-hairline bg-white text-text-secondary hover:border-primary'
              }`}
            >
              {x.label}
            </Link>
          ))}
        </div>
      </nav>

      <Panel title={`${people.length.toLocaleString('ko-KR')}명`}>
        {people.length === 0 ? (
          <Empty>조건에 맞는 회원이 없습니다.</Empty>
        ) : (
          <ul className="divide-y divide-hairline-soft">
            {people.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                <PersonLine person={p} userId={p.id} />
                <span className="shrink-0 text-right text-[11px] leading-tight text-text-tertiary">
                  가입 {formatKst(p.created_at, true)}
                  <br />
                  최근 로그인 {formatKst(p.last_sign_in_at, true)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
