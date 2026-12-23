'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, User, LogOut, ShoppingCart } from 'lucide-react';
import { createClient } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { getCartCount } from '@/lib/cart';
import { setClientUser } from '@/lib/client-scope';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import MobileMenu from './MobileMenu';

export default function Header() {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const supabase = createClient();
  // 로그인 후 보던 화면으로 돌아오도록 현재 경로를 넘긴다
  const pathname = usePathname();
  const isAuthPage = !!pathname && ['/login', '/signup', '/reset-password'].some((p) => pathname.startsWith(p));
  const loginHref = pathname && pathname !== '/' && !pathname.startsWith('/login') ? `/login?redirect=${encodeURIComponent(pathname)}` : '/login';

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setClientUser(data.user?.id ?? null); // 계정별 로컬 상태(장바구니·최근본상품·검색어) 활성화
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setClientUser(session?.user?.id ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setCartCount(getCartCount());
    const onStorage = () => setCartCount(getCartCount());
    window.addEventListener('storage', onStorage);
    window.addEventListener('cart-updated', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('cart-updated', onStorage);
    };
  }, []);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleLogout = async () => {
    // 앱: 로그아웃한 기기로 다른 사람의 주문 알림이 가지 않도록 토큰부터 제거
    const { isNative } = await import('@/lib/capacitor');
    if (isNative) {
      const { unregisterPushToken } = await import('@/lib/native-push');
      await unregisterPushToken();
    }
    await supabase.auth.signOut();
    window.location.href = '/';
  };

  return (
    <>
      <header
        className={cn(
          'fixed top-0 left-0 right-0 z-40 transition-all duration-200',
          isScrolled ? 'bg-white/95 backdrop-blur-md shadow-sm' : 'bg-white'
        )}
        style={{
          paddingTop: 'var(--safe-area-top)',
          paddingLeft: 'var(--safe-area-left)',
          paddingRight: 'var(--safe-area-right)',
        }}
      >
        <div className="mx-auto px-2 sm:px-3 lg:px-4">
          <div className="flex items-center justify-between h-16">
            {/* Left: Logo + Nav */}
            <div className="flex items-center gap-1 lg:gap-2">
              <Link href="/" aria-label="딸깍소싱 홈" className="flex items-center gap-2 pl-1 text-primary flex-shrink-0">
                <svg width="30" height="30" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <rect width="28" height="28" rx="8" fill="#ff385c" />
                  <path d="M8 14.5L12.5 19L20 9.5" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="20" cy="8" r="3" fill="#ff7a90" />
                </svg>
                <span
                  className="text-[21px] leading-none tracking-[-0.02em] font-extrabold"
                  style={{ fontFamily: '"Paperlogy Logo", var(--font-body)' }}
                >
                  딸깍소싱
                </span>
              </Link>
            </div>

            {/* Right: Cart + Auth */}
            <div className="flex items-center gap-2 lg:gap-3">
              <Link
                href="/cart"
                aria-label="장바구니"
                className="relative hidden md:block p-2 text-text-secondary hover:text-primary transition-colors"
              >
                <ShoppingCart className="w-5 h-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-primary text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {cartCount > 9 ? '9+' : cartCount}
                  </span>
                )}
              </Link>

              {user ? (
                <div className="hidden md:flex items-center gap-3">
                  <Link
                    href="/mypage"
                    className="flex items-center gap-2 text-sm text-text-secondary hover:text-primary transition-colors"
                  >
                    <User className="w-4 h-4" />
                    마이페이지
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="로그아웃"
                    title="로그아웃"
                    className="flex items-center justify-center w-10 h-10 -mr-2 text-sm text-text-tertiary hover:text-danger transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              ) : !isAuthPage ? (
                <Link
                  href={loginHref}
                  className="hidden md:inline-flex items-center px-4 py-2 bg-primary text-white text-[15px] font-bold rounded-[var(--radius-sm)] hover:bg-primary-60 transition-colors"
                >
                  로그인
                </Link>
              ) : null}

              {/* 모바일: 장바구니·마이는 하단 탭에 있다. 비로그인이면 로그인 버튼만 보여준다 */}
              {!user && !isAuthPage && (
                <Link
                  href={loginHref}
                  className="md:hidden inline-flex items-center min-h-11 px-3 text-sm font-semibold text-primary-active"
                >
                  로그인
                </Link>
              )}

              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label="메뉴 열기"
                className="md:hidden w-11 h-11 flex items-center justify-center text-text-secondary hover:text-primary transition-colors"
              >
                <Menu className="w-6 h-6" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <MobileMenu
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        user={user}
        onLogout={handleLogout}
      />

      <div className="h-16" style={{ marginTop: 'var(--safe-area-top)' }} />
    </>
  );
}
