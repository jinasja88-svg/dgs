import { notFound } from 'next/navigation';
import { AdminHeader, Empty, EventRow, Panel, PersonTags } from '@/components/admin/ActivityBits';
import UserSupportHistory from '@/components/admin/UserSupportHistory';
import { PROVIDER_LABEL, formatKst, loadPeople, loadUserActivity, requireAdminPage, type ActivityEvent } from '@/lib/admin/activity';

export const metadata = { title: '회원 상세' };

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const person = (await loadPeople([id])).get(id);
  if (!person) notFound();
  const activity = await loadUserActivity(id);

  const facts: Array<[string, string]> = [
    ['이메일', person.email || '-'],
    ['로그인 수단', person.provider ? PROVIDER_LABEL[person.provider] ?? person.provider : '-'],
    ['회사(사업자)', person.company || '-'],
    ['가입', formatKst(person.created_at)],
    ['최근 로그인', formatKst(person.last_sign_in_at)],
  ];

  const sections: Array<{ key: keyof typeof activity; title: string; empty: string }> = [
    { key: 'orders', title: '소싱 주문', empty: '주문이 없습니다.' },
    { key: 'searches', title: '상품 검색', empty: '검색 기록이 없습니다.' },
    { key: 'wishlist', title: '찜한 상품', empty: '찜한 상품이 없습니다.' },
    { key: 'ai', title: 'AI·이미지 검색 (하루 합계)', empty: '이용 기록이 없습니다.' },
  ];

  return (
    <div className="mx-auto max-w-[1160px]">
      <AdminHeader title={person.name || person.email || '회원'} back="/admin/users" backLabel="사용자 목록" />

      <Panel>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <PersonTags person={person} />
          {person.role !== 'admin' && !person.company && <span className="text-xs text-text-tertiary">일반 회원</span>}
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([k, v]) => (
            <div key={k} className="flex min-w-0 justify-between gap-3 sm:block">
              <dt className="shrink-0 text-xs text-text-tertiary">{k}</dt>
              <dd className="min-w-0 truncate text-right text-text-primary sm:text-left">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <div className="grid gap-x-4 lg:grid-cols-2">
        {sections.map((s) => (
          <EventPanel key={s.key} title={s.title} empty={s.empty} events={activity[s.key]} />
        ))}
      </div>

      <Panel title="상담·문의 이력">
        <UserSupportHistory userId={id} />
      </Panel>
    </div>
  );
}

function EventPanel({ title, empty, events }: { title: string; empty: string; events: ActivityEvent[] }) {
  return (
    <Panel title={`${title}${events.length ? ` (${events.length >= 50 ? '최근 50건' : `${events.length}건`})` : ''}`}>
      {events.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="max-h-[360px] divide-y divide-hairline-soft overflow-y-auto">
          {events.map((e, i) => (
            <EventRow key={i} e={e} hidePerson />
          ))}
        </ul>
      )}
    </Panel>
  );
}
