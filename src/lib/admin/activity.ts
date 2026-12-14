import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';

/**
 * 관리자 이용 현황 조회 — 회원·접속·검색·찜·주문·상담·AI 이용을 요약하고, 숫자별로 누가 언제 무엇을 했는지 보여 준다.
 * 이미 쌓이고 있는 데이터만 읽는다(새로 수집하는 기록 없음). 모두 service role 로 읽으므로
 * 호출하는 페이지·API 는 반드시 requireAdminPage() / requireAdminApi() 로 관리자를 먼저 확인한다.
 * 비밀번호·토큰·결제키 같은 값은 고르지 않는다.
 */

export const WINDOW_DAYS = 30;

export const ACTIVITY_TYPES = ['users', 'logins', 'searches', 'wishlist', 'orders', 'support', 'ai'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  users: '전체 회원',
  logins: '접속 회원',
  searches: '상품 검색',
  wishlist: '찜',
  orders: '소싱 주문',
  support: '상담·문의',
  ai: 'AI·이미지 검색',
};

/** 기간 없이 전체를 보여 주는 종류 */
export const ALL_TIME_TYPES: ActivityType[] = ['users'];

export function isActivityType(v: string): v is ActivityType {
  return (ACTIVITY_TYPES as readonly string[]).includes(v);
}

export type Person = {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  created_at: string | null;
  company: string | null;
  provider: string | null;
  last_sign_in_at: string | null;
  deleted: boolean;
};

export type ActivityEvent = {
  at: string;
  userId: string | null;
  detail: string;
  meta?: string;
  href?: string;
};

export type DailyRow = { date: string; signups: number; searches: number; orders: number };

export type Overview = {
  totalUsers: number;
  newUsers: number;
  activeUsers: number;
  businessUsers: number;
  searches: number;
  searchers: number;
  wishlist: number;
  orders: number;
  paidOrders: number;
  orderAmount: number;
  support: number;
  needsAdmin: number;
  aiCalls: number;
  aiUsers: number;
  daily: DailyRow[];
};

// ─── 권한 ─────────────────────────────────────────────────────

/** 서버 컴포넌트용: 관리자가 아니면 로그인/홈으로 돌려보낸다 (proxy 의 /admin 검사와 별개로 한 번 더) */
export async function requireAdminPage(): Promise<string> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/admin');
  if (!(await isAdmin(user.id))) redirect('/');
  return user.id;
}

/** API 라우트용: 관리자면 null, 아니면 401/403 응답 정보를 돌려준다 */
export async function requireAdminApi(): Promise<{ status: 401 | 403; error: string } | null> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: 401, error: '로그인이 필요합니다' };
  if (!(await isAdmin(user.id))) return { status: 403, error: '권한이 없습니다' };
  return null;
}

// ─── 날짜 (한국 시각) ─────────────────────────────────────────

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function kstDate(iso: string | Date): string {
  const t = typeof iso === 'string' ? new Date(iso).getTime() : iso.getTime();
  return new Date(t + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function isKstDate(v: string | undefined | null): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

/** KST 날짜 하루의 [시작, 끝) UTC ISO */
function kstDayRange(date: string): [string, string] {
  const start = new Date(Date.parse(`${date}T00:00:00Z`) - KST_OFFSET_MS);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return [start.toISOString(), end.toISOString()];
}

/** 최근 WINDOW_DAYS 일(오늘 포함, KST)의 시작 시각 */
function windowStart(): string {
  const today = kstDate(new Date());
  const start = Date.parse(`${today}T00:00:00Z`) - KST_OFFSET_MS - (WINDOW_DAYS - 1) * 24 * 60 * 60 * 1000;
  return new Date(start).toISOString();
}

function windowDates(): string[] {
  const today = Date.parse(`${kstDate(new Date())}T00:00:00Z`);
  return Array.from({ length: WINDOW_DAYS }, (_, i) =>
    new Date(today - (WINDOW_DAYS - 1 - i) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
}

export function formatKst(iso: string | null | undefined, dateOnly = false): string {
  if (!iso) return '-';
  const d = new Date(new Date(iso).getTime() + KST_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const thisYear = new Date(Date.now() + KST_OFFSET_MS).getUTCFullYear();
  const datePart = y === thisYear ? `${m}.${day}` : `${y}.${m}.${day}`;
  if (dateOnly) return datePart;
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${datePart} ${hh}:${mm}`;
}

// ─── 사람 ─────────────────────────────────────────────────────

export const PROVIDER_LABEL: Record<string, string> = {
  google: '구글',
  kakao: '카카오',
  apple: '애플',
  email: '이메일',
};

type AuthInfo = { provider: string | null; last_sign_in_at: string | null; deleted: boolean };

/** auth.users 의 로그인 수단·마지막 로그인 시각 (service role, 최대 5,000명) */
async function loadAuthInfo(): Promise<Map<string, AuthInfo>> {
  const admin = createAdminClient();
  const out = new Map<string, AuthInfo>();
  for (let page = 1; page <= 5; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data) break;
    for (const u of data.users) {
      const providers = (u.app_metadata?.providers as string[] | undefined) ?? [];
      const provider = (u.app_metadata?.provider as string | undefined) ?? providers[0] ?? null;
      out.set(u.id, {
        provider,
        last_sign_in_at: u.last_sign_in_at ?? null,
        deleted: !!(u as { deleted_at?: string | null }).deleted_at,
      });
    }
    if (data.users.length < 1000) break;
  }
  return out;
}

type ProfileRow = {
  id: string;
  email: string | null;
  name: string | null;
  role: string | null;
  created_at: string | null;
  business_info: { company_name?: string } | null;
};

/** 회원 정보(이름·메일·회사·로그인 수단). ids 를 주면 그 사람들만 */
export async function loadPeople(ids?: string[]): Promise<Map<string, Person>> {
  const admin = createAdminClient();
  const out = new Map<string, Person>();
  if (ids && ids.length === 0) return out;
  const unique = ids ? Array.from(new Set(ids)) : null;

  const rows: ProfileRow[] = [];
  if (unique) {
    for (let i = 0; i < unique.length; i += 200) {
      const { data } = await admin
        .from('profiles')
        .select('id, email, name, role, created_at, business_info')
        .in('id', unique.slice(i, i + 200));
      rows.push(...((data ?? []) as ProfileRow[]));
    }
  } else {
    for (let from = 0; from < 20000; from += 1000) {
      const { data } = await admin
        .from('profiles')
        .select('id, email, name, role, created_at, business_info')
        .order('created_at', { ascending: false })
        .range(from, from + 999);
      rows.push(...((data ?? []) as ProfileRow[]));
      if (!data || data.length < 1000) break;
    }
  }

  const auth = await loadAuthInfo();
  for (const p of rows) {
    const a = auth.get(p.id);
    out.set(p.id, {
      id: p.id,
      email: p.email,
      name: p.name,
      role: p.role ?? 'user',
      created_at: p.created_at,
      company: p.business_info?.company_name?.trim() || null,
      provider: a?.provider ?? null,
      last_sign_in_at: a?.last_sign_in_at ?? null,
      deleted: a ? a.deleted : true,
    });
  }
  return out;
}

// ─── 요약 ─────────────────────────────────────────────────────

const PAID_STATUSES = ['paid', 'purchasing', 'shipping', 'delivered'];

type OrderRow = {
  id: string;
  user_id: string;
  order_number: string;
  status: string;
  total_krw: number;
  service_fee: number;
  shipping_fee: number;
  items: Array<{ title?: string; quantity?: number; sku_name?: string }> | null;
  created_at: string;
  business_info: { company_name?: string } | null;
};

function orderAmount(o: Pick<OrderRow, 'total_krw' | 'service_fee' | 'shipping_fee'>): number {
  return (o.total_krw || 0) + (o.service_fee || 0) + (o.shipping_fee || 0);
}

async function selectAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null }>,
  max = 10000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data } = await build(from, from + 999);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadOverview(): Promise<Overview> {
  const admin = createAdminClient();
  const since = windowStart();
  const sinceDate = kstDate(since);

  const [people, searches, wishlistRes, orders, chats, inquiries, returns, ai] = await Promise.all([
    loadPeople(),
    selectAll<{ user_id: string; searched_at: string }>((f, t) =>
      admin.from('search_history').select('user_id, searched_at').gte('searched_at', since).range(f, t),
    ),
    admin.from('sourcing_wishlist_items').select('id', { count: 'exact', head: true }).gte('added_at', since),
    selectAll<Pick<OrderRow, 'status' | 'total_krw' | 'service_fee' | 'shipping_fee' | 'created_at'>>((f, t) =>
      admin
        .from('sourcing_orders')
        .select('status, total_krw, service_fee, shipping_fee, created_at')
        .gte('created_at', since)
        .range(f, t),
    ),
    admin.from('cs_chat_conversations').select('needs_admin, created_at, last_message_at').gte('last_message_at', since),
    admin.from('cs_inquiries').select('id', { count: 'exact', head: true }).gte('created_at', since),
    admin.from('cs_returns').select('id', { count: 'exact', head: true }).gte('created_at', since),
    admin.from('user_api_usage_daily').select('user_id, calls').gte('usage_date', sinceDate),
  ]);

  const list = Array.from(people.values());
  const daily = new Map<string, DailyRow>(windowDates().map((d) => [d, { date: d, signups: 0, searches: 0, orders: 0 }]));
  for (const p of list) {
    if (p.created_at) {
      const row = daily.get(kstDate(p.created_at));
      if (row) row.signups++;
    }
  }
  for (const s of searches) {
    const row = daily.get(kstDate(s.searched_at));
    if (row) row.searches++;
  }
  for (const o of orders) {
    const row = daily.get(kstDate(o.created_at));
    if (row) row.orders++;
  }

  const paid = orders.filter((o) => PAID_STATUSES.includes(o.status));
  const chatRows = (chats.data ?? []) as Array<{ needs_admin?: boolean }>;
  const aiRows = (ai.data ?? []) as Array<{ user_id: string; calls: number }>;

  return {
    totalUsers: list.filter((p) => !p.deleted).length,
    newUsers: list.filter((p) => p.created_at && p.created_at >= since).length,
    activeUsers: list.filter((p) => p.last_sign_in_at && p.last_sign_in_at >= since).length,
    businessUsers: list.filter((p) => p.company).length,
    searches: searches.length,
    searchers: new Set(searches.map((s) => s.user_id)).size,
    wishlist: wishlistRes.count ?? 0,
    orders: orders.length,
    paidOrders: paid.length,
    orderAmount: paid.reduce((s, o) => s + orderAmount(o), 0),
    support: chatRows.length + (inquiries.count ?? 0) + (returns.count ?? 0),
    needsAdmin: chatRows.filter((c) => c.needs_admin).length,
    aiCalls: aiRows.reduce((s, r) => s + (r.calls || 0), 0),
    aiUsers: new Set(aiRows.map((r) => r.user_id)).size,
    daily: Array.from(daily.values()),
  };
}

// ─── 상세 내역 ─────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  pending: '결제 대기',
  paid: '결제 완료',
  purchasing: '구매 진행',
  shipping: '배송 중',
  delivered: '배송 완료',
  cancelled: '취소',
};

const AI_FEATURE_LABEL: Record<string, string> = {
  'image-search': '이미지 검색',
  'detail-generate': '상세페이지 생성',
};

const CHAT_STATUS_LABEL: Record<string, string> = { open: '진행 중', closed: '종료' };

function summarizeItems(items: OrderRow['items']): string {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return '상품 정보 없음';
  const first = list[0]?.title?.trim() || '상품';
  return list.length > 1 ? `${first} 외 ${list.length - 1}건` : first;
}

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;

/**
 * 종류별 상세 내역. date(KST, YYYY-MM-DD)를 주면 그날 하루, 아니면 최근 WINDOW_DAYS 일.
 * userId 를 주면 그 사람 것만.
 */
export async function loadEvents(
  type: ActivityType,
  opts: { date?: string; userId?: string; limit?: number; allTime?: boolean } = {},
): Promise<ActivityEvent[]> {
  const admin = createAdminClient();
  const limit = Math.min(opts.limit ?? 500, 1000);
  const [from, to] = opts.date
    ? kstDayRange(opts.date)
    : [opts.allTime ? '2000-01-01T00:00:00.000Z' : windowStart(), null];

  // 기간·회원 조건을 붙인다. (supabase 쿼리 빌더 제네릭이 너무 깊어져 타입은 느슨하게 둔다)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const range = (q: any, col: string): any => {
    let out = q.gte(col, from);
    if (to) out = out.lt(col, to);
    if (opts.userId) out = out.eq('user_id', opts.userId);
    return out;
  };

  switch (type) {
    case 'users': {
      const people = Array.from((await loadPeople(opts.userId ? [opts.userId] : undefined)).values())
        .filter((p) => !p.deleted && (!opts.date || (p.created_at && kstDate(p.created_at) === opts.date)))
        .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
      return people.slice(0, limit).map((p) => ({
        at: p.created_at ?? '',
        userId: p.id,
        detail: '회원 가입',
        meta: `${p.provider ? `${PROVIDER_LABEL[p.provider] ?? p.provider} 로그인` : '로그인 수단 알 수 없음'}${p.company ? ` · ${p.company}` : ''}`,
      }));
    }
    case 'logins': {
      // 로그인할 때마다 남기는 기록은 없다. Supabase Auth 의 '마지막 로그인 시각'으로 최근 접속한 회원을 보여 준다.
      const people = Array.from((await loadPeople(opts.userId ? [opts.userId] : undefined)).values())
        .filter((p) => p.last_sign_in_at && p.last_sign_in_at >= from && (!to || p.last_sign_in_at < to))
        .sort((a, b) => (b.last_sign_in_at ?? '').localeCompare(a.last_sign_in_at ?? ''));
      return people.slice(0, limit).map((p) => ({
        at: p.last_sign_in_at as string,
        userId: p.id,
        detail: '마지막 로그인',
        meta: p.provider ? `${PROVIDER_LABEL[p.provider] ?? p.provider} 계정` : undefined,
      }));
    }
    case 'searches': {
      const { data } = await range(admin.from('search_history').select('user_id, keyword, searched_at'), 'searched_at')
        .order('searched_at', { ascending: false })
        .limit(limit);
      return ((data ?? []) as Array<{ user_id: string; keyword: string; searched_at: string }>).map((r) => ({
        at: r.searched_at,
        userId: r.user_id,
        detail: r.keyword,
      }));
    }
    case 'wishlist': {
      const { data } = await range(
        admin.from('sourcing_wishlist_items').select('user_id, product_id, title, price_krw, added_at'),
        'added_at',
      )
        .order('added_at', { ascending: false })
        .limit(limit);
      return ((data ?? []) as Array<{ user_id: string; product_id: string; title: string; price_krw: number | null; added_at: string }>).map((r) => ({
        at: r.added_at,
        userId: r.user_id,
        detail: r.title,
        meta: r.price_krw ? won(r.price_krw) : undefined,
        href: `/shop/${r.product_id}`,
      }));
    }
    case 'orders': {
      const { data } = await range(
        admin
          .from('sourcing_orders')
          .select('id, user_id, order_number, status, total_krw, service_fee, shipping_fee, items, created_at, business_info'),
        'created_at',
      )
        .order('created_at', { ascending: false })
        .limit(limit);
      return ((data ?? []) as OrderRow[]).map((o) => ({
        at: o.created_at,
        userId: o.user_id,
        detail: summarizeItems(o.items),
        meta: `${o.order_number} · ${STATUS_LABEL[o.status] ?? o.status} · ${won(orderAmount(o))}${
          o.business_info?.company_name ? ` · ${o.business_info.company_name}` : ''
        }`,
        href: `/admin/sourcing-orders?q=${encodeURIComponent(o.order_number)}`,
      }));
    }
    case 'support': {
      const [chats, inquiries, returns] = await Promise.all([
        range(admin.from('cs_chat_conversations').select('id, user_id, status, needs_admin, last_message, last_message_at'), 'last_message_at')
          .order('last_message_at', { ascending: false })
          .limit(limit),
        range(admin.from('cs_inquiries').select('user_id, title, category, status, created_at'), 'created_at')
          .order('created_at', { ascending: false })
          .limit(limit),
        range(admin.from('cs_returns').select('user_id, return_type, reason, status, created_at'), 'created_at')
          .order('created_at', { ascending: false })
          .limit(limit),
      ]);
      const events: ActivityEvent[] = [
        ...((chats.data ?? []) as Array<{ id: string; user_id: string; status: string; needs_admin?: boolean; last_message: string | null; last_message_at: string }>).map((c) => ({
          at: c.last_message_at,
          userId: c.user_id,
          detail: c.last_message || '(메시지 없음)',
          meta: `채팅 상담 · ${CHAT_STATUS_LABEL[c.status] ?? c.status}${c.needs_admin ? ' · 관리자 확인 필요' : ''}`,
          href: `/admin/chat?c=${c.id}`,
        })),
        ...((inquiries.data ?? []) as Array<{ user_id: string; title: string; category: string; status: string; created_at: string }>).map((q) => ({
          at: q.created_at,
          userId: q.user_id,
          detail: q.title,
          meta: `1:1 문의 · ${q.status === 'open' ? '답변 대기' : '답변 완료'}`,
          href: '/admin/cs',
        })),
        ...((returns.data ?? []) as Array<{ user_id: string; return_type: string; reason: string; status: string; created_at: string }>).map((r) => ({
          at: r.created_at,
          userId: r.user_id,
          detail: `${r.return_type === 'exchange' ? '교환' : '반품'} 요청`,
          meta: `반품·교환 · ${r.status}`,
          href: '/admin/cs',
        })),
      ];
      return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
    }
    case 'ai': {
      // 일별 집계만 있다(호출마다 남기는 기록 없음). 하루 한 줄: 누가 어떤 기능을 몇 번 썼는지.
      const sinceDate = opts.date ?? kstDate(from);
      let q = admin.from('user_api_usage_daily').select('user_id, usage_date, feature, calls, updated_at').gte('usage_date', sinceDate);
      if (opts.date) q = q.lte('usage_date', opts.date);
      if (opts.userId) q = q.eq('user_id', opts.userId);
      const { data } = await q.order('usage_date', { ascending: false }).limit(limit);
      return ((data ?? []) as Array<{ user_id: string; usage_date: string; feature: string; calls: number; updated_at: string }>).map((r) => ({
        at: r.updated_at,
        userId: r.user_id,
        detail: `${AI_FEATURE_LABEL[r.feature] ?? r.feature} ${r.calls}회`,
        meta: `${Number(r.usage_date.slice(5, 7))}월 ${Number(r.usage_date.slice(8))}일 합계`,
      }));
    }
  }
}

export function countByUser(events: ActivityEvent[], weight?: (e: ActivityEvent) => number) {
  const map = new Map<string, { userId: string; count: number; last: string }>();
  for (const e of events) {
    if (!e.userId) continue;
    const cur = map.get(e.userId) ?? { userId: e.userId, count: 0, last: e.at };
    cur.count += weight ? weight(e) : 1;
    if (e.at > cur.last) cur.last = e.at;
    map.set(e.userId, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

export function countByDetail(events: ActivityEvent[]) {
  const map = new Map<string, number>();
  for (const e of events) {
    const key = e.detail.trim().toLowerCase();
    if (key) map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

// ─── 회원 한 명 ────────────────────────────────────────────────

export async function loadUserActivity(userId: string) {
  const types: ActivityType[] = ['orders', 'searches', 'wishlist', 'support', 'ai'];
  const results = await Promise.all(types.map((t) => loadEvents(t, { userId, limit: 50, allTime: true })));
  return Object.fromEntries(types.map((t, i) => [t, results[i]])) as Record<
    'orders' | 'searches' | 'wishlist' | 'support' | 'ai',
    ActivityEvent[]
  >;
}
