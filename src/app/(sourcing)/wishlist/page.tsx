'use client';

import { useState, useEffect } from 'react';
import { Heart, Trash2, Search } from 'lucide-react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Skeleton from '@/components/ui/Skeleton';
import { formatPrice } from '@/lib/utils';
import { createClient } from '@/lib/supabase';

interface WishlistItem {
  product_id: string;
  title: string;
  title_zh?: string;
  image: string;
  price_krw: number;
  price_cny: number;
  seller_name?: string;
  added_at: string;
}

const WISHLIST_KEY = 'ddalkkak-wishlist';

function getLocalWishlist(): WishlistItem[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveLocalWishlist(items: WishlistItem[]) {
  localStorage.setItem(WISHLIST_KEY, JSON.stringify(items));
}

function proxyImg(url: string): string {
  if (!url) return '';
  if (url.includes('alicdn.com') || url.includes('1688.com/img')) {
    return `/api/image-proxy?url=${encodeURIComponent(url)}`;
  }
  return url;
}

export default function WishlistPage() {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    const supabase = createClient();

    async function load() {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        setItems(getLocalWishlist());
        setIsLoggedIn(false);
        setIsLoaded(true);
        return;
      }

      setIsLoggedIn(true);

      // DB에서 찜 목록 로드
      const res = await fetch('/api/sourcing/wishlist');
      const dbItems: WishlistItem[] = res.ok ? await res.json() : [];

      // localStorage → DB 마이그레이션 (1회)
      const localItems = getLocalWishlist();
      const dbProductIds = new Set(dbItems.map((i) => i.product_id));
      const toMigrate = localItems.filter((i) => !dbProductIds.has(i.product_id));

      if (toMigrate.length > 0) {
        const results = await Promise.allSettled(
          toMigrate.map((item) =>
            fetch('/api/sourcing/wishlist', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(item),
            }).then((r) => { if (!r.ok) throw new Error('failed'); return r; })
          )
        );

        const failedCount = results.filter((r) => r.status === 'rejected').length;

        if (failedCount === 0) {
          // 모든 항목 성공 시에만 localStorage 삭제
          localStorage.removeItem(WISHLIST_KEY);
        } else {
          // 실패한 항목만 localStorage에 유지
          const failedItems = toMigrate.filter((_, i) => results[i].status === 'rejected');
          saveLocalWishlist(failedItems);
          toast.error(`찜한 상품 ${failedCount}개를 계정에 옮기지 못했습니다. 잠시 후 다시 시도해 주세요.`);
        }

        // 마이그레이션 후 DB 재조회
        const res2 = await fetch('/api/sourcing/wishlist');
        const merged: WishlistItem[] = res2.ok ? await res2.json() : dbItems;
        setItems(merged);
      } else {
        if (localItems.length > 0) localStorage.removeItem(WISHLIST_KEY);
        setItems(dbItems);
      }

      setIsLoaded(true);
    }

    load();
  }, []);

  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const removeItem = async (productId: string) => {
    if (isLoggedIn) {
      // 서버가 거절했는데 화면에서만 지워지는 일이 없도록 응답을 확인한다
      const res = await fetch(`/api/sourcing/wishlist?product_id=${productId}`, { method: 'DELETE' }).catch(() => null);
      if (!res?.ok) {
        toast.error('삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
    } else {
      const updated = items.filter((item) => item.product_id !== productId);
      saveLocalWishlist(updated);
    }
    setItems((prev) => prev.filter((item) => item.product_id !== productId));
  };

  const clearAll = async () => {
    setShowClearConfirm(false);
    if (isLoggedIn) {
      const results = await Promise.all(
        items.map((item) =>
          fetch(`/api/sourcing/wishlist?product_id=${item.product_id}`, { method: 'DELETE' })
            .then((res) => ({ id: item.product_id, ok: res.ok }))
            .catch(() => ({ id: item.product_id, ok: false }))
        )
      );
      const failed = new Set(results.filter((r) => !r.ok).map((r) => r.id));
      setItems((prev) => prev.filter((item) => failed.has(item.product_id)));
      if (failed.size > 0) toast.error(`${failed.size}개 상품을 삭제하지 못했습니다. 다시 시도해 주세요.`);
      return;
    }
    saveLocalWishlist([]);
    setItems([]);
  };

  if (!isLoaded) {
    return (
      <div className="max-w-[1280px] mx-auto p-4 sm:p-6 lg:p-8" aria-busy="true">
        <div className="space-y-4">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-60" />
          <div className="space-y-3 pt-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1280px] mx-auto p-4 sm:p-6 lg:p-8">
      <div className="flex items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">찜 목록</h1>
          <p className="text-sm text-text-tertiary mt-1">
            {items.length > 0 ? `찜한 상품 ${items.length.toLocaleString('ko-KR')}개` : '관심 있는 상품을 모아 두세요'}
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className="flex-shrink-0 min-h-11 pl-3 text-sm text-text-secondary hover:text-danger transition-colors"
          >
            전체 삭제
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-border-light py-16 px-4 text-center">
          <Heart className="w-12 h-12 text-muted-soft mx-auto mb-4" aria-hidden="true" />
          <p className="text-text-primary font-medium mb-1">찜한 상품이 없습니다</p>
          <p className="text-sm text-text-tertiary mb-6">상품 사진의 하트를 누르면 여기에 모입니다</p>
          <Link href="/shop" className="inline-flex items-center justify-center min-h-11 px-5 py-2.5 text-[15px] font-medium leading-[1.25] bg-primary text-on-primary hover:bg-primary-active rounded-[var(--radius-sm)] transition-colors">
            <Search className="w-4 h-4 mr-1.5" aria-hidden="true" />
            상품 검색하기
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {!isLoggedIn && (
            <p className="text-xs text-text-tertiary">
              지금은 이 기기에만 저장됩니다.{' '}
              <Link href="/login?redirect=/wishlist" className="underline text-text-secondary">로그인</Link>하면 계정에 저장되어 다른 기기에서도 볼 수 있습니다.
            </p>
          )}
          {items.map((item) => (
            <div
              key={item.product_id}
              className="bg-white border border-border-light rounded-[var(--radius-lg)] p-3 sm:p-4 flex items-center gap-3 sm:gap-4 hover:shadow-card transition-shadow"
            >
              <Link href={`/shop/${item.product_id}`} className="flex-shrink-0" aria-label={`${item.title} 상품 보기`}>
                <div className="w-[72px] h-[72px] sm:w-20 sm:h-20 bg-surface-soft rounded-[var(--radius-sm)] overflow-hidden">
                  {item.image ? (
                    <img
                      src={proxyImg(item.image)}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-2xl">📦</div>
                  )}
                </div>
              </Link>

              <div className="flex-1 min-w-0">
                <Link href={`/shop/${item.product_id}`} className="hover:text-primary transition-colors">
                  <h3 className="text-sm font-medium text-text-primary line-clamp-2 sm:line-clamp-1 break-words">{item.title}</h3>
                </Link>
                <div className="flex items-baseline gap-2 mt-1.5">
                  <span className="text-base font-bold text-text-primary">{formatPrice(item.price_krw)}</span>
                  <span className="text-xs text-text-tertiary">¥{item.price_cny}</span>
                </div>
                {item.seller_name && (
                  <p className="text-xs text-text-tertiary mt-0.5 truncate">{item.seller_name}</p>
                )}
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {/* 모바일은 사진·상품명이 같은 링크라 버튼을 생략해 제목 자리를 확보한다 */}
                <Link
                  href={`/shop/${item.product_id}`}
                  className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium leading-[1.25] bg-canvas text-ink border border-ink hover:bg-surface-soft rounded-[var(--radius-sm)] transition-colors"
                >
                  상품 보기
                </Link>
                <button
                  type="button"
                  aria-label={`${item.title} 찜 해제`}
                  onClick={() => removeItem(item.product_id)}
                  className="w-11 h-11 -mr-2 flex items-center justify-center text-text-tertiary hover:text-danger transition-colors rounded-[var(--radius-sm)] hover:bg-danger-5"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={showClearConfirm} onClose={() => setShowClearConfirm(false)} title="찜 목록 비우기" size="sm">
        <p className="text-sm text-text-secondary mb-5">찜한 상품 {items.length}개를 모두 삭제할까요? 되돌릴 수 없습니다.</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setShowClearConfirm(false)}>취소</Button>
          <Button variant="danger" className="flex-1" onClick={clearAll}>모두 삭제</Button>
        </div>
      </Modal>
    </div>
  );
}
