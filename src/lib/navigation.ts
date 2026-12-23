import {
  Activity,
  BarChart3,
  Bell,
  LayoutDashboard,
  MessageCircle,
  MessagesSquare,
  Package,
  Search,
  ShoppingBag,
  TrendingUp,
  FileText,
  Heart,
  Inbox,
  ClipboardList,
  ShoppingCart,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

/**
 * 앱 메인 네비게이션 — Header(데스크톱은 사이드바로 이동) / SidebarNav /
 * 모바일 하단 탭이 공유하는 단일 출처.
 */
export const navItems: NavItem[] = [
  { label: '상품 검색', href: '/shop', icon: Search },
  { label: '쿠팡 분석', href: '/coupang', icon: TrendingUp },
  { label: '상세페이지', href: '/detail-generator', icon: FileText },
  { label: '찜 목록', href: '/wishlist', icon: Heart },
  { label: '주문 내역', href: '/sourcing-orders', icon: ClipboardList },
];

/**
 * 모바일 하단 탭 — 구매 흐름(검색 → 찜 → 장바구니 → 주문 → 마이)만 둔다.
 * 셀러 도구(쿠팡분석·상세페이지)는 햄버거 메뉴와 마이페이지에서 들어간다.
 */
export const mobileTabItems: NavItem[] = [
  { label: '검색', href: '/shop', icon: Search },
  { label: '찜', href: '/wishlist', icon: Heart },
  { label: '장바구니', href: '/cart', icon: ShoppingCart },
  { label: '주문', href: '/sourcing-orders', icon: ClipboardList },
  { label: '마이', href: '/mypage', icon: User },
];

/** 하단 탭을 숨기는 화면: 로그인·결제(전용 하단 바 사용)·상품 상세(구매 바가 그 자리를 쓴다) */
export function shouldHideMobileTabs(pathname: string): boolean {
  if (['/login', '/signup', '/reset-password', '/callback', '/checkout'].some((p) => pathname === p || pathname.startsWith(p + '/'))) {
    return true;
  }
  return /^\/shop\/[^/]+$/.test(pathname);
}

/** 안 본 상담 수 배지를 다는 메뉴 */
export const ADMIN_CONSULTATIONS_HREF = '/admin/consultations';

export const adminNavItems: NavItem[] = [
  { label: '대시보드', href: '/admin', icon: LayoutDashboard },
  { label: '소싱 주문', href: '/admin/sourcing-orders', icon: Package },
  { label: '상담 내역', href: ADMIN_CONSULTATIONS_HREF, icon: Inbox },
  { label: '일반 주문', href: '/admin/orders', icon: ShoppingBag },
  { label: '사용자', href: '/admin/users', icon: Users },
];

export const adminSidebarOnlyItems: NavItem[] = [
  { label: '이용 현황', href: '/admin/activity/users', icon: TrendingUp },
  { label: 'API 모니터', href: '/admin/api-monitor', icon: Activity },
  { label: 'CS 관리', href: '/admin/cs', icon: MessageCircle },
  { label: '실시간 상담', href: '/admin/chat', icon: MessagesSquare },
  { label: '정산', href: '/admin/settlement', icon: BarChart3 },
  { label: '공지 관리', href: '/admin/notices', icon: Bell },
];

/** sourcing 관련 라우트에서만 검색창/사이드바 노출 */
export const SOURCING_PREFIXES = [
  '/shop',
  '/coupang',
  '/detail-generator',
  '/wishlist',
  '/sourcing-orders',
  '/cart',
];


export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + '/');
}
