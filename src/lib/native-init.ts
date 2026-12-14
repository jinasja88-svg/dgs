import { isNative, platform } from './capacitor';
import { NATIVE_APP_SCHEME, getSafeRedirectPath } from './native-scheme';
import { initPushNotifications } from './native-push';
import { isBootDone, isBootSplashActive, subscribeBootReady } from './boot-splash';

/** 네이티브 앱 초기화 — providers.tsx에서 한 번만 호출 */
export async function initNativeApp(): Promise<void> {
  if (!isNative) return;
  document.documentElement.classList.add('native-app');

  // ── 스플래시 → 로딩 화면 ──
  // 같은 디자인의 웹 로딩 화면(#boot-splash)이 떠 있으면 그 컴포넌트(src/components/BootSplash.tsx)가
  // 네이티브 스플래시를 페이드 없이 걷고, 첫 화면이 준비되면 스스로 사라진다.
  // 로딩 화면이 없는 화면(로그인·결제)에서는 예전처럼 첫 화면이 그려진 뒤에 페이드로 걷는다.
  // (네이티브 설정의 launchShowDuration 은 사이트가 응답하지 않을 때의 상한)
  const bootSplash = isBootSplashActive() || isBootDone();
  if (!isBootSplashActive()) {
    import('@capacitor/splash-screen')
      .then(({ SplashScreen }) => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});
        }));
      })
      .catch(() => {});
  }

  const [{ App }, { StatusBar, Style }, { Network }, { Browser }] = await Promise.all([
    import('@capacitor/app'),
    import('@capacitor/status-bar'),
    import('@capacitor/network'),
    import('@capacitor/browser'),
  ]);

  // ── Android 뒤로가기 버튼 ──
  if (platform === 'android') {
    App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
      } else {
        App.exitApp();
      }
    });
  }

  // ── 딥링크 복귀 (OAuth 로그인 완료 → 앱) ──
  // 시스템 브라우저에서 인증을 마치면 com.naturebalance.ddalkkak://callback?code=... 로 돌아온다.
  // PKCE 검증값은 이 웹뷰의 쿠키에 있으므로, 웹뷰에서 /callback 을 열어 서버가 세션을 교환하게 한다.
  App.addListener('appUrlOpen', ({ url }) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (parsed.protocol !== `${NATIVE_APP_SCHEME}:` || parsed.host !== 'callback') return;

    Browser.close().catch(() => {
      // Android는 close 미지원 — Custom Tab은 앱 복귀 시 뒤로 밀려난다
    });

    const code = parsed.searchParams.get('code');
    if (!code) {
      window.location.href = '/login?error=auth_failed';
      return;
    }
    const redirect = getSafeRedirectPath(parsed.searchParams.get('redirect'));
    window.location.href = `/callback?code=${encodeURIComponent(code)}&redirect=${encodeURIComponent(redirect)}`;
  });

  // ── 푸시 알림 ──
  initPushNotifications().catch(() => {
    // 푸시 미설정 환경(시뮬레이터 등)에서는 무시
  });

  // ── StatusBar 스타일 ──
  // 분홍 로딩 화면이 떠 있는 동안은 밝은 아이콘(분홍 바탕), 사라지면 흰 배경 + 어두운 아이콘.
  const applyAppBars = async () => {
    try {
      await StatusBar.setStyle({ style: Style.Light });
      if (platform === 'android') await StatusBar.setBackgroundColor({ color: '#ffffff' });
    } catch {
      // StatusBar API가 지원되지 않는 환경 무시
    }
  };
  if (bootSplash && !isBootDone()) {
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      if (platform === 'android') await StatusBar.setBackgroundColor({ color: '#ff385c' });
    } catch {
      // 무시
    }
    if (isBootDone()) {
      await applyAppBars();
    } else {
      const unsub = subscribeBootReady(() => {
        if (!isBootDone()) return;
        unsub();
        void applyAppBars();
      });
    }
  } else {
    await applyAppBars();
  }

  // ── 네트워크 상태 감지 ──
  Network.addListener('networkStatusChange', (status) => {
    if (!status.connected) {
      // 오프라인 시 간단한 알림
      const el = document.getElementById('native-offline-toast');
      if (el) el.style.display = 'flex';
    } else {
      const el = document.getElementById('native-offline-toast');
      if (el) el.style.display = 'none';
    }
  });

  // ── 외부 링크는 시스템 브라우저로 열기 ──
  document.addEventListener('click', (e) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href) return;

    // 외부 URL인 경우 시스템 브라우저로 열기
    try {
      const url = new URL(href, window.location.origin);
      if (url.origin !== window.location.origin) {
        e.preventDefault();
        Browser.open({ url: href });
      }
    } catch {
      // 상대 경로 등은 무시
    }
  });
}
