/** 네이티브 앱 커스텀 URL 스킴 (앱 ID와 동일). OAuth 복귀·결제 앱 복귀에 사용. */
export const NATIVE_APP_SCHEME = 'com.naturebalance.ddalkkak';

/** 열린 리다이렉트 방지: 사이트 내부 경로만 허용 */
export function getSafeRedirectPath(value: string | null | undefined, fallback = '/mypage'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}
