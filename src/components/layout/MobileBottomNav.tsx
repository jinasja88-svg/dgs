'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ADMIN_CONSULTATIONS_HREF, adminNavItems, isActivePath, mobileTabItems, shouldHideMobileTabs, type NavItem } from '@/lib/navigation';
import { getCartCount } from '@/lib/cart';
import { cn } from '@/lib/utils';
import { useAdminUnseenCount } from '@/lib/use-admin-unseen';

function isAdminNavActive(pathname: string, href: string): boolean {
  return href === '/admin' ? pathname === '/admin' : isActivePath(pathname, href);
}

function MobileNavLink({
  item,
  active,
  badge,
}: {
  item: NavItem;
  active: boolean;
  badge?: number;
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[var(--radius-sm)] px-1 py-1 text-[11px] leading-none transition-colors',
        // 작은 글씨는 대비를 위해 진한 브랜드 색을 쓴다
        active ? 'text-primary-active font-semibold' : 'text-text-secondary font-medium'
      )}
    >
      <span className="relative">
        <item.icon className="h-[22px] w-[22px] flex-shrink-0" />
        {!!badge && (
          <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 bg-primary-active text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
      </span>
      <span className="w-full truncate text-center">{item.label}</span>
    </Link>
  );
}

export default function MobileBottomNav() {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith('/admin');
  const hidden = !isAdmin && shouldHideMobileTabs(pathname);
  const [cartCount, setCartCount] = useState(0);
  const adminUnseen = useAdminUnseenCount(isAdmin);

  useEffect(() => {
    const sync = () => setCartCount(getCartCount());
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('cart-updated', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('cart-updated', sync);
    };
  }, [pathname]);

  // 탭을 숨긴 화면에서는 탭 높이를 0으로 알려, 채팅 버튼 등 하단 고정 요소가 빈 자리를 남기지 않게 한다
  useEffect(() => {
    if (!hidden) return;
    const root = document.documentElement;
    root.style.setProperty('--mobile-bottom-nav-height', '0px');
    return () => {
      root.style.removeProperty('--mobile-bottom-nav-height');
    };
  }, [hidden]);

  if (hidden) return null;

  if (isAdmin) {
    return (
      <>
        <div
          className="lg:hidden h-[calc(var(--mobile-bottom-nav-height)+var(--safe-area-bottom))]"
          aria-hidden="true"
        />
        <nav
          className="lg:hidden fixed inset-x-0 bottom-0 z-40 h-[calc(var(--mobile-bottom-nav-height)+var(--safe-area-bottom))] border-t border-border bg-white px-1 pt-1 pb-[calc(0.25rem+var(--safe-area-bottom))]"
          style={{
            paddingLeft: 'calc(var(--safe-area-left) + 0.25rem)',
            paddingRight: 'calc(var(--safe-area-right) + 0.25rem)',
          }}
        >
          <div className="flex h-full items-center justify-around gap-0.5">
            {adminNavItems.map((item) => (
              <MobileNavLink
                key={item.href}
                item={item}
                active={isAdminNavActive(pathname, item.href)}
                badge={item.href === ADMIN_CONSULTATIONS_HREF ? adminUnseen : undefined}
              />
            ))}
          </div>
        </nav>
      </>
    );
  }

  return (
    <>
      <div
        className="md:hidden h-[calc(var(--mobile-bottom-nav-height)+var(--safe-area-bottom))]"
        aria-hidden="true"
      />
      <nav
        aria-label="주요 메뉴"
        className="md:hidden fixed inset-x-0 bottom-0 z-50 h-[calc(var(--mobile-bottom-nav-height)+var(--safe-area-bottom))] border-t border-border-light bg-white px-1 pt-1 pb-[calc(0.25rem+var(--safe-area-bottom))]"
        style={{
          paddingLeft: 'calc(var(--safe-area-left) + 0.25rem)',
          paddingRight: 'calc(var(--safe-area-right) + 0.25rem)',
        }}
      >
        <div className="flex h-full items-center justify-around gap-0.5">
          {mobileTabItems.map((item) => (
            <MobileNavLink
              key={item.href}
              item={item}
              active={isActivePath(pathname, item.href)}
              badge={item.href === '/cart' ? cartCount : undefined}
            />
          ))}
        </div>
      </nav>
    </>
  );
}
