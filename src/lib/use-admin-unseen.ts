'use client';

import { useEffect, useState } from 'react';

const POLL_MS = 30_000;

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
    load();
    const t = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      disposed = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled]);

  return enabled ? count : 0;
}
