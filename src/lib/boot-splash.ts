/**
 * 앱을 열 때 네이티브 스플래시와 끊김 없이 이어지는 로딩 화면(#boot-splash) 조율기.
 *
 *  네이티브 스플래시(분홍 바탕 · 흰 로고 카드 · 딸깍소싱 · 문구)
 *   → 같은 디자인의 웹 오버레이 + 진행 막대 (첫 화면 데이터를 불러오는 동안)
 *   → 준비되면 부드럽게 사라지며 첫 화면.
 *
 *  - 앱(Capacitor)에서만 보인다. head 의 bootSplashScript 가 첫 페인트 전에 html 에
 *    `native-app` · `boot-splash-on` 클래스를 붙이고, CSS 는 그 클래스가 있을 때만 오버레이를 그린다.
 *    웹 브라우저에서는 아무것도 보이지 않는다.
 *  - /shop 은 첫 상품 목록이 오면(markPageReady), 나머지 화면은 그려지는 즉시 준비 완료.
 *  - BOOT_SPLASH_TIMEOUT_MS 가 지나면 데이터가 늦어도 걷는다. 스크립트가 아예 돌지 못해도
 *    CSS 안전장치 애니메이션이 몇 초 뒤 오버레이를 감춘다.
 */

export const BOOT_SPLASH_TIMEOUT_MS = 6000;
export const BOOT_SPLASH_CLASS = 'boot-splash-on';

/** 로그인·결제 화면은 로딩 화면 없이 바로 보여 준다 */
const SKIP_PREFIXES = ['/login', '/signup', '/reset-password', '/checkout', '/callback'];

export function isSplashRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return true;
  return !SKIP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 첫 화면 데이터를 기다리는 화면. 나머지는 그려지면 바로 걷는다 */
export function needsPageReady(pathname: string | null | undefined): boolean {
  return pathname === '/' || pathname === '/shop';
}

/** 첫 페인트 전에 실행되는 인라인 스크립트 (오래된 웹뷰를 위해 ES5) */
export function bootSplashScript(): string {
  return (
    `(function(){var r=document.documentElement,p=location.pathname||"/";` +
    `try{var c=window.Capacitor;if(!(c&&c.isNativePlatform&&c.isNativePlatform()))return;` +
    `r.classList.add("native-app");if(c.getPlatform)r.classList.add("native-"+c.getPlatform());` +
    `var s=${JSON.stringify(SKIP_PREFIXES)};for(var i=0;i<s.length;i++){if(p===s[i]||p.indexOf(s[i]+"/")===0)return;}` +
    `r.classList.add("${BOOT_SPLASH_CLASS}");}catch(e){}})();`
  );
}

export function isBootSplashActive(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains(BOOT_SPLASH_CLASS);
}

let pageReady = false;
let timedOut = false;
let done = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const emit = () => {
  for (const fn of Array.from(listeners)) fn();
};

export function isBootReady(): boolean {
  return done || timedOut || pageReady;
}

export function startBootSplashTimer(ms = BOOT_SPLASH_TIMEOUT_MS): void {
  if (timer !== null || isBootReady()) return;
  timer = setTimeout(() => {
    timer = null;
    if (timedOut) return;
    timedOut = true;
    emit();
  }, ms);
}

export function markPageReady(): void {
  if (pageReady) return;
  pageReady = true;
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  emit();
}

/** 오버레이가 완전히 사라졌을 때 (상태바 색 복구 등에 쓴다) */
export function markBootDone(): void {
  if (done) return;
  done = true;
  if (typeof document !== 'undefined') document.documentElement.classList.remove(BOOT_SPLASH_CLASS);
  emit();
}

export function isBootDone(): boolean {
  return done;
}

export function subscribeBootReady(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
