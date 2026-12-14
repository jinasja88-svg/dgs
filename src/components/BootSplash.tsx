'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  isBootReady,
  isBootSplashActive,
  markBootDone,
  markPageReady,
  needsPageReady,
  startBootSplashTimer,
  subscribeBootReady,
} from '@/lib/boot-splash';

const FADE_MS = 300;
/** 네이티브 스플래시를 걷은 뒤 로딩 화면을 최소한 이만큼은 보여 준다 (진행 막대가 깜빡이고 마는 것 방지) */
const MIN_VISIBLE_MS = 500;

/** Android 12+ 시스템 스플래시 아이콘의 흰 카드 크기(dp = CSS px). res/drawable/splash_icon.xml 은 288dp 안에 130 단위 카드 */
const ANDROID_SPLASH_CARD_PX = 130;

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/**
 * 같은 디자인의 오버레이가 덮고 있으니 네이티브 스플래시는 페이드 없이 걷는다. 웹 브라우저에서는 바로 끝난다.
 * Android 는 시스템 스플래시가 아이콘만 화면 가운데에 보여 주므로, 오버레이 로고를 그 자리·크기에 겹쳐 두었다가
 * 스플래시를 걷은 뒤 제자리로 올리고 글자를 들인다(html.native-android .boot-splash.bs-entered).
 */
async function hideNativeSplash(): Promise<void> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const { SplashScreen } = await import('@capacitor/splash-screen');
    // 오버레이가 실제로 화면에 그려진 뒤에 걷는다. 하이드레이션 직후 effect 는 첫 페인트 전에 돌 수 있어
    // 그대로 걷으면 웹뷰의 빈 흰 화면이 한 프레임 비친다. 두 프레임 + 여유를 두고, 스타일이 적용됐는지 확인한다.
    const deadline = Date.now() + 1000;
    let el: HTMLElement | null = null;
    for (;;) {
      await nextFrame();
      el = document.getElementById('boot-splash');
      const painted = !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
      if (painted || Date.now() > deadline) break;
    }

    const logo = el?.querySelector<HTMLElement>('.bs-logo');
    const android = Capacitor.getPlatform() === 'android';
    if (android && logo) {
      const r = logo.getBoundingClientRect();
      if (r.width > 0) {
        const scale = ANDROID_SPLASH_CARD_PX / r.width;
        const dy = window.innerHeight / 2 - (r.top + r.height / 2);
        logo.style.transition = 'none';
        logo.style.transform = `translateY(${dy}px) scale(${scale})`;
      }
    }
    await nextFrame();
    await new Promise((r) => setTimeout(r, 60));
    await SplashScreen.hide({ fadeOutDuration: 0 });

    if (android && el) {
      // 시스템 스플래시는 hide() 뒤에도 짧게 페이드아웃한다. 아이콘이 다 사라진 뒤(같은 자리에 겹쳐 있으니 티가 안 난다) 올린다.
      await new Promise((r) => setTimeout(r, 380));
      await nextFrame();
      if (logo) {
        logo.style.transition = '';
        logo.style.transform = '';
      }
      el.classList.add('bs-entered');
    }
  } catch {
    // 플러그인이 없거나 이미 닫혔으면 무시
    document.getElementById('boot-splash')?.classList.add('bs-entered');
  }
}

/**
 * 앱 첫 로딩 화면. 네이티브 스플래시(assets/splash-source.html)와 같은 배치·크기로 그려
 * 네이티브 스플래시를 걷어도 화면이 바뀌지 않게 하고, 첫 화면 데이터가 준비되면 페이드아웃한다.
 * 보이는지 여부는 CSS(html.boot-splash-on)가 정하므로 서버 렌더링과 하이드레이션이 어긋나지 않는다.
 */
export default function BootSplash() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<'show' | 'leaving' | 'gone'>('show');

  useEffect(() => {
    if (phase !== 'show') return;
    if (!isBootSplashActive()) {
      markBootDone();
      setPhase('gone');
      return;
    }
    if (!needsPageReady(pathname)) markPageReady();
    startBootSplashTimer();

    let raf1 = 0;
    let raf2 = 0;
    let doneTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      // 첫 화면이 실제로 그려진 다음 프레임에 걷는다
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setPhase('leaving');
          doneTimer = setTimeout(() => {
            markBootDone();
            setPhase('gone');
          }, FADE_MS);
        });
      });
    };

    // 네이티브 스플래시를 먼저 걷고(오버레이가 그 아래에서 먼저 사라지면 스플래시 → 첫 화면이 뚝 끊긴다)
    // 최소 표시 시간이 지난 뒤, 첫 화면이 준비되면 페이드아웃한다.
    let cancelled = false;
    let unsub: (() => void) | null = null;
    let minTimer: ReturnType<typeof setTimeout> | null = null;
    // 스플래시 플러그인이 응답하지 않아도 갇히지 않게 상한을 둔다
    const nativeHidden = Promise.race([hideNativeSplash(), new Promise<void>((r) => setTimeout(r, 1500))]);
    nativeHidden.then(() => {
      if (cancelled) return;
      minTimer = setTimeout(() => {
        if (cancelled) return;
        if (isBootReady()) finish();
        else {
          unsub = subscribeBootReady(() => {
            if (isBootReady()) {
              unsub?.();
              unsub = null;
              finish();
            }
          });
        }
      }, MIN_VISIBLE_MS);
    });
    return () => {
      cancelled = true;
      unsub?.();
      if (minTimer) clearTimeout(minTimer);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (doneTimer) clearTimeout(doneTimer);
    };
  }, [pathname, phase]);

  if (phase === 'gone') return null;

  return (
    <div
      id="boot-splash"
      className={`boot-splash${phase === 'leaving' ? ' leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="딸깍소싱 불러오는 중"
    >
      <div className="bs-hero">
        <div className="bs-logo" aria-hidden="true">
          <svg viewBox="0 0 1024 1024">
            <path d="M292 530L458 696L732 348" stroke="#ff385c" strokeWidth="96" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="732" cy="292" r="110" fill="#ffb3c0" />
          </svg>
        </div>
        <div className="bs-name">딸깍소싱</div>
        <p className="bs-tag">
          중국 1688 도매 상품,
          <br />
          <b>딸깍</b> 한 번이면 내 손안에
        </p>
        <div className="bs-progress" aria-hidden="true">
          <span className="bs-progress-bar" />
        </div>
      </div>
    </div>
  );
}
