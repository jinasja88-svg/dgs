import { Capacitor } from '@capacitor/core';
import { isNative, platform } from './capacitor';

/**
 * 앱에서 브라우저 창을 띄우지 않고 OS 기본 로그인 시트로 인증한다.
 * - Apple(iOS): 시스템 Sign in with Apple 시트
 * - Google: Android는 계정 선택 시트(Credential Manager), iOS는 Google Sign-In
 * 받은 ID 토큰은 supabase.auth.signInWithIdToken 으로 세션과 교환한다.
 *
 * 이 플러그인이 없는 예전 앱 빌드나 클라이언트 ID가 설정되지 않은 환경에서는
 * 'unavailable' 을 돌려주고, 호출한 쪽이 기존 시스템 브라우저 방식으로 진행한다.
 */

const GOOGLE_WEB_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';
const GOOGLE_IOS_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID || '';

export type NativeLoginProvider = 'google' | 'apple';
export type NativeLoginResult =
  | { status: 'ok'; token: string; nonce: string }
  | { status: 'unavailable' }
  | { status: 'cancelled' }
  | { status: 'failed' };

export function canUseNativeLogin(provider: NativeLoginProvider): boolean {
  if (!isNative || !Capacitor.isPluginAvailable('SocialLogin')) return false;
  if (provider === 'apple') return platform === 'ios';
  if (platform === 'android') return !!GOOGLE_WEB_CLIENT_ID;
  if (platform === 'ios') return !!GOOGLE_WEB_CLIENT_ID && !!GOOGLE_IOS_CLIENT_ID;
  return false;
}

async function createNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

let initialized = false;

export async function nativeLogin(provider: NativeLoginProvider): Promise<NativeLoginResult> {
  if (!canUseNativeLogin(provider)) return { status: 'unavailable' };

  try {
    const { SocialLogin } = await import('@capgo/capacitor-social-login');
    if (!initialized) {
      await SocialLogin.initialize({
        ...(GOOGLE_WEB_CLIENT_ID
          ? {
              google: {
                webClientId: GOOGLE_WEB_CLIENT_ID,
                ...(GOOGLE_IOS_CLIENT_ID
                  ? { iOSClientId: GOOGLE_IOS_CLIENT_ID, iOSServerClientId: GOOGLE_WEB_CLIENT_ID }
                  : {}),
              },
            }
          : {}),
        ...(platform === 'ios' ? { apple: { redirectUrl: '' } } : {}),
      });
      initialized = true;
    }

    // 제공자에는 해시한 nonce를, Supabase에는 원본을 넘긴다 (토큰 재사용 방지)
    const { raw, hashed } = await createNonce();
    const response =
      provider === 'google'
        ? await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'], nonce: hashed } })
        : await SocialLogin.login({ provider: 'apple', options: { scopes: ['email', 'name'], nonce: hashed } });

    const token = (response.result as { idToken?: string | null }).idToken;
    if (!token) return { status: 'failed' };
    return { status: 'ok', token, nonce: raw };
  } catch (err) {
    const message = String((err as { message?: string })?.message || err).toLowerCase();
    // 사용자가 시트를 닫은 경우 — 브라우저로 넘기지 않고 조용히 끝낸다
    if (/cancel|1001|dismiss|closed by user/.test(message)) return { status: 'cancelled' };
    console.warn('[native-login] failed, falling back to browser flow:', message);
    return { status: 'failed' };
  }
}
