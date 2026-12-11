'use client';

import { useEffect, useState } from 'react';

const POLL_MS = 30_000;

/** 상담 목록·채팅 화면이 새 집계를 받으면 알려 배지를 바로 맞춘다 */
export const ADMIN_UNSEEN_EVENT = 'admin-unseen-count';

export function announceAdminUnseen(count: number) {
  window.dispatchEvent(new CustomEvent<number>(ADMIN_UNSEEN_EVENT, { detail: count }));
}

/** 관리자 메뉴 배지: 안 본 상담 대화 수. enabled 일 때만 /api/admin/chat 을 주기적으로 읽는다 */
export function useAdminUnseenCount(enabled: boolean): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/admin/chat', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!disposed) setCount(data.summary?.unseen ?? 0);
      } catch {}
    };
    const onAnnounce = (e: Event) => setCount((e as CustomEvent<number>).detail);
    load();
    const t = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    window.addEventListener(ADMIN_UNSEEN_EVENT, onAnnounce);
    return () => {
      disposed = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener(ADMIN_UNSEEN_EVENT, onAnnounce);
    };
  }, [enabled]);

  return enabled ? count : 0;
}
