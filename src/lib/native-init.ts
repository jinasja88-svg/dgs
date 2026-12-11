import { isNative, platform } from './capacitor';
import { NATIVE_APP_SCHEME, getSafeRedirectPath } from './native-scheme';
import { initPushNotifications } from './native-push';

/** 네이티브 앱 초기화 — providers.tsx에서 한 번만 호출 */
export async function initNativeApp(): Promise<void> {
  if (!isNative) return;
  document.documentElement.classList.add('native-app');

  // ── 스플래시: 첫 화면이 그려진 뒤에 내린다 (네이티브 설정의 launchShowDuration은 사이트가 안 뜰 때의 상한) ──
  import('@capacitor/splash-screen')
    .then(({ SplashScreen }) => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});
      }));
    })
    .catch(() => {});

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

  // ── StatusBar 스타일 (흰 배경 + 어두운 아이콘) ──
  try {
    await StatusBar.setStyle({ style: Style.Light });
    if (platform === 'android') {
      await StatusBar.setBackgroundColor({ color: '#ffffff' });
    }
  } catch {
    // StatusBar API가 지원되지 않는 환경 무시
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
