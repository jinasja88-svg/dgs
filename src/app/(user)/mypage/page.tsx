'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Package, PackageCheck, Settings, ShoppingBag, User } from 'lucide-react';
import { createClient } from '@/lib/supabase';
import Badge from '@/components/ui/Badge';
import Skeleton from '@/components/ui/Skeleton';
import { formatPrice, formatDate } from '@/lib/utils';
import type { Profile, SourcingOrder } from '@/types';

export default function MyPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [orders, setOrders] = useState<SourcingOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [counts, setCounts] = useState({ total: 0, shipping: 0, delivered: 0 });
  const supabase = createClient();

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        // 세션이 만료된 경우 — 로딩 화면에 머물지 않고 로그인으로 보낸다
        window.location.href = '/login?redirect=/mypage';
        return;
      }

      // 건수는 최근 5건이 아니라 전체 기준으로 센다
      const countOrders = (status?: string) => {
        let q = supabase.from('sourcing_orders').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
        q = status ? q.eq('status', status) : q.neq('status', 'cancelled');
        return q;
      };
      const [profileRes, ordersRes, totalRes, shippingRes, deliveredRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('sourcing_orders').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(3),
        countOrders(),
        countOrders('shipping'),
        countOrders('delivered'),
      ]);
      setCounts({ total: totalRes.count ?? 0, shipping: shippingRes.count ?? 0, delivered: deliveredRes.count ?? 0 });
      if (ordersRes.error) setLoadError(true);

      let profileData = profileRes.data;
      if (!profileData) {
        const { data: created } = await supabase.from('profiles').upsert({
          id: user.id,
          email: user.email || '',
          name: user.user_metadata?.full_name || user.user_metadata?.name || '',
          avatar_url: user.user_metadata?.avatar_url || null,
        }).select().single();
        profileData = created;
      }
      if (profileData) setProfile(profileData as Profile);
      if (ordersRes.data) setOrders(ordersRes.data as SourcingOrder[]);
      setLoading(false);
    }
    load().catch(() => {
      setLoadError(true);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6" aria-busy="true">
        <Skeleton className="h-24" />
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}
        </div>
      </div>
    );
  }

  const summaryCards = [
    { icon: ShoppingBag, label: '전체 주문', value: counts.total, href: '/sourcing-orders' },
    { icon: Package, label: '배송중', value: counts.shipping, href: '/sourcing-orders' },
    { icon: PackageCheck, label: '배송 완료', value: counts.delivered, href: '/sourcing-orders' },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-2xl font-bold text-text-primary mb-6">마이페이지</h1>

      {/* Profile summary */}
      <div className="bg-white border border-border rounded-[var(--radius-lg)] p-4 sm:p-6 mb-6 flex flex-wrap items-center gap-4">
        <div className="w-14 h-14 bg-primary-5 rounded-full flex items-center justify-center flex-shrink-0">
          <User className="w-7 h-7 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-text-primary truncate">{profile?.name || '사용자'}</h2>
          <p className="text-sm text-text-tertiary truncate">{profile?.email}</p>
        </div>
        <div className={`flex items-center gap-3 ${profile?.role === 'admin' ? 'w-full sm:w-auto justify-end' : ''}`}>
          {profile?.role === 'admin' && (
            <Link
              href="/admin"
              className="flex items-center gap-1.5 min-h-9 text-sm font-medium text-white bg-primary px-3 py-1.5 rounded-[var(--radius-sm)] hover:bg-primary-active transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              관리자 페이지
            </Link>
          )}
          <Link
            href="/mypage/profile"
            className="inline-flex items-center min-h-11 text-sm text-primary-active hover:underline"
          >
            프로필 설정
          </Link>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-8">
        {summaryCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="bg-white border border-border rounded-[var(--radius-lg)] p-3 sm:p-5 hover:shadow-card-hover transition-shadow"
          >
            <div className="flex items-center gap-1.5 sm:gap-3 mb-2">
              <card.icon className="w-4 h-4 sm:w-5 sm:h-5 text-primary flex-shrink-0" aria-hidden="true" />
              <span className="text-[13px] sm:text-sm text-text-secondary whitespace-nowrap">{card.label}</span>
            </div>
            <span className="text-2xl font-bold text-text-primary">{card.value}</span>
          </Link>
        ))}
      </div>

      {/* Quick links */}
      <div className="grid sm:grid-cols-2 gap-3 mb-8">
        {[
          { label: '주문 내역', href: '/sourcing-orders' },
          { label: '배송지 관리', href: '/mypage/addresses' },
          { label: '리뷰 관리', href: '/mypage/reviews' },
          { label: '상담·문의 내역', href: '/mypage/support-history' },
          { label: '1:1 문의', href: '/mypage/inquiries' },
          { label: '반품·교환', href: '/mypage/returns' },
          { label: '프로필 설정 · 회원 탈퇴', href: '/mypage/profile' },
          { label: '쿠팡 분석 (셀러 도구)', href: '/coupang' },
          { label: '상세페이지 생성 (셀러 도구)', href: '/detail-generator' },
          { label: '공지사항', href: '/notices' },
          { label: '이용안내', href: '/guide' },
          { label: '자주 묻는 질문', href: '/faq' },
        ].map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="flex items-center justify-between px-5 min-h-12 py-3 bg-white border border-border rounded-[var(--radius-md)] text-sm font-medium text-text-secondary hover:bg-surface-soft hover:text-ink transition-colors"
          >
            {link.label}
            <ChevronRight className="w-4 h-4 text-text-tertiary flex-shrink-0" aria-hidden="true" />
          </Link>
        ))}
      </div>

      {/* Recent orders */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">최근 주문</h2>
        <Link href="/sourcing-orders" className="inline-flex items-center min-h-11 text-sm text-text-secondary hover:text-ink">
          전체 보기
        </Link>
      </div>
      {loadError ? (
        <p role="alert" className="text-sm text-text-secondary py-8 text-center">
          주문 내역을 불러오지 못했습니다. <Link href="/sourcing-orders" className="underline">주문 목록</Link>에서 다시 확인해 주세요.
        </p>
      ) : !orders.length ? (
        <div className="text-center py-10 border border-border rounded-[var(--radius-md)]">
          <p className="text-sm text-text-tertiary mb-4">아직 주문 내역이 없습니다.</p>
          <Link
            href="/shop"
            className="inline-flex items-center justify-center min-h-11 px-5 text-sm font-medium bg-canvas text-ink border border-ink hover:bg-surface-soft rounded-[var(--radius-sm)]"
          >
            상품 둘러보기
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.slice(0, 3).map((order) => (
            <Link
              key={order.id}
              href={`/sourcing-orders/${order.id}`}
              className="flex items-center justify-between gap-3 p-4 bg-white border border-border rounded-[var(--radius-md)] hover:shadow-card-hover transition-shadow"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{order.order_number}</p>
                <p className="text-xs text-text-tertiary">{formatDate(order.created_at)}</p>
              </div>
              <div className="flex flex-col-reverse items-end gap-1 sm:flex-row sm:items-center sm:gap-3 flex-shrink-0">
                <span className="text-sm font-bold whitespace-nowrap">{formatPrice(order.total_krw + order.service_fee + order.shipping_fee)}</span>
                <Badge status={order.status} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
