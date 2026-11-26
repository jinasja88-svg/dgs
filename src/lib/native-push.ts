import { platform } from './capacitor';
import { getSafeRedirectPath } from './native-scheme';

const SENT_KEY = 'ddalkkak-push-registered';
const TOKEN_KEY = 'ddalkkak-push-token';

/** 서버에 기기 토큰 등록. 비로그인(401)이면 조용히 넘어가고 다음 페이지 로드에서 다시 시도한다. */
async function sendTokenToServer(token: string): Promise<void> {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    if (sessionStorage.getItem(SENT_KEY) === token) return;
  } catch {
    // 스토리지 접근 불가 시 매번 전송
  }
  const res = await fetch('/api/push/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, platform }),
  });
  if (res.ok) {
    try {
      sessionStorage.setItem(SENT_KEY, token);
    } catch {
      // 무시
    }
  }
}

/**
 * 네이티브 푸시 초기화 — native-init.ts 에서 호출.
 * 로그인한 사용자에게만 권한을 요청한다(첫 실행 직후 권한 팝업을 띄우지 않기 위함).
 */
export async function initPushNotifications(): Promise<void> {
  const { PushNotifications } = await import('@capacitor/push-notifications');

  // 알림을 탭하면 해당 화면(주문 상세 등)으로 이동
  PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const url = (action.notification.data as { url?: string } | undefined)?.url;
    if (url) window.location.href = getSafeRedirectPath(url, '/sourcing-orders');
  });

  PushNotifications.addListener('registration', ({ value }) => {
    sendTokenToServer(value).catch(() => {});
  });

  const me = await fetch('/api/push/register').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!me?.authenticated) return;

  let status = await PushNotifications.checkPermissions();
  if (status.receive === 'prompt' || status.receive === 'prompt-with-rationale') {
    status = await PushNotifications.requestPermissions();
  }
  if (status.receive !== 'granted') return;

  await PushNotifications.register();
}

/** 로그아웃 직전에 호출 — 이 기기의 토큰을 서버에서 제거 */
export async function unregisterPushToken(): Promise<void> {
  let token: string | null = null;
  try {
    token = localStorage.getItem(TOKEN_KEY);
    sessionStorage.removeItem(SENT_KEY);
  } catch {
    // 무시
  }
  if (!token) return;
  await fetch('/api/push/register', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  }).catch(() => {});
}
