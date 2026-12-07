'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { X, TrendingUp, FileText, Headphones, HelpCircle, Bell, BookOpen, Building2, LogOut } from 'lucide-react';
import type { User as SupabaseUser } from '@supabase/supabase-js';

interface MobileMenuProps {
  isOpen: boolean;
  onClose: () => void;
  user: SupabaseUser | null;
  onLogout: () => void;
}

// 검색·찜·장바구니·주문·마이는 하단 탭에 있으므로, 여기에는 탭에 없는 것만 둔다
const toolItems = [
  { label: '쿠팡 분석', href: '/coupang', icon: TrendingUp },
  { label: '상세페이지 생성', href: '/detail-generator', icon: FileText },
];

const supportItems = [
  { label: '공지사항', href: '/notices', icon: Bell },
  { label: '이용안내 · FAQ', href: '/faq', icon: HelpCircle },
  { label: '사용자 매뉴얼', href: '/guide', icon: BookOpen },
  { label: '문의하기', href: '/contact', icon: Headphones },
  { label: '회사소개 · 사업자 정보', href: '/about', icon: Building2 },
];

const linkCls = 'flex items-center gap-3 px-6 min-h-12 text-[15px] text-text-secondary hover:bg-surface hover:text-primary-active transition-colors';

export default function MobileMenu({ isOpen, onClose, user, onLogout }: MobileMenuProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    // z-[60]: 하단 탭(z-50)·채팅 버튼 위에 뜬다
    <div className="fixed inset-0 z-[60] md:hidden">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="메뉴"
        className="fixed top-0 right-0 bottom-0 w-72 max-w-[85vw] bg-white shadow-xl animate-slide-in-right flex flex-col pt-[var(--safe-area-top)] pb-[var(--safe-area-bottom)]"
      >
        <div className="flex flex-shrink-0 items-center justify-between pl-6 pr-2 py-2 border-b border-border">
          <span className="text-lg font-bold text-primary-active">메뉴</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="메뉴 닫기"
            className="w-11 h-11 flex items-center justify-center hover:bg-surface rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          <nav aria-label="셀러 도구" className="py-3">
            <p className="px-6 pb-1 text-xs font-semibold text-text-tertiary">셀러 도구</p>
            {toolItems.map((item) => (
              <Link key={item.href} href={item.href} onClick={onClose} className={linkCls}>
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="고객 지원" className="py-3 border-t border-border">
            <p className="px-6 pb-1 text-xs font-semibold text-text-tertiary">고객 지원</p>
            {supportItems.map((item) => (
              <Link key={item.href} href={item.href} onClick={onClose} className={linkCls}>
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex-shrink-0 border-t border-border px-6 py-3">
          {user ? (
            <button
              type="button"
              onClick={() => { onLogout(); onClose(); }}
              className="flex items-center gap-3 min-h-11 text-sm text-text-secondary hover:text-danger transition-colors"
            >
              <LogOut className="w-4 h-4" />
              로그아웃
            </button>
          ) : (
            <Link
              href="/login"
              onClick={onClose}
              className="block w-full text-center py-3 bg-primary text-white text-[15px] font-bold rounded-[var(--radius-md)] hover:bg-primary-60 transition-colors"
            >
              로그인
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
