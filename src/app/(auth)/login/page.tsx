'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { isNative, platform } from '@/lib/capacitor';
import { NATIVE_APP_SCHEME, getSafeRedirectPath } from '@/lib/native-scheme';
import { nativeLogin } from '@/lib/native-social-login';

const CONSENT_KEY = 'ddalkkak-terms-agreed';

function LoginContent() {
  const supabase = createClient();
  const searchParams = useSearchParams();
  const redirect = getSafeRedirectPath(searchParams.get('redirect'));
  const queryError = searchParams.get('error');
  const [hashError, setHashError] = useState<string | null>(null);
  // 동의는 사용자가 직접 체크해야 한다(미리 체크해 두지 않음). 한 번 동의한 기기에서는 다음부터 기억한다.
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<string | null>(null);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  // 네이티브 여부는 클라이언트에서만 알 수 있어 마운트 후 결정 (hydration 불일치 방지)
  const [showApple, setShowApple] = useState(false);

  const canLogin = agreeTerms && agreePrivacy;
  // 동의 없이 로그인 버튼을 누르면 버튼을 막아두는 대신 무엇을 해야 하는지 알려준다
  const [consentNudge, setConsentNudge] = useState(false);
  const setAgreeAll = (checked: boolean) => {
    setAgreeTerms(checked);
    setAgreePrivacy(checked);
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailLoading) return;
    if (!canLogin) {
      setConsentNudge(true);
      return;
    }
    setEmailLoading(true);
    setEmailError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        // 400: 잘못된 계정 정보. 그 외(네트워크·서버 오류)는 비밀번호 문제로 안내하지 않는다.
        setEmailError(
          error.status === 400
            ? '이메일 또는 비밀번호가 올바르지 않습니다.'
            : '로그인하지 못했습니다. 네트워크 상태를 확인하고 다시 시도해주세요.'
        );
        setEmailLoading(false);
        return;
      }
    } catch {
      setEmailError('로그인하지 못했습니다. 네트워크 상태를 확인하고 다시 시도해주세요.');
      setEmailLoading(false);
      return;
    }
    rememberConsent();
    window.location.assign(redirect);
  };

  useEffect(() => {
    setShowApple(isNative && platform === 'ios');
    try {
      if (localStorage.getItem(CONSENT_KEY)) {
        setAgreeTerms(true);
        setAgreePrivacy(true);
      }
    } catch {}
    const hash = window.location.hash;
    if (hash) {
      const params = new URLSearchParams(hash.substring(1));
      // 제공자가 돌려준 영문 원문 대신 안내 문구를 보여준다
      if (params.get('error') || params.get('error_description')) {
        setHashError(
          params.get('error') === 'access_denied'
            ? '로그인을 취소하셨습니다.'
            : '로그인에 실패했습니다. 다시 시도해주세요.'
        );
      }
    }
  }, []);

  const rememberConsent = () => {
    try {
      localStorage.setItem(CONSENT_KEY, new Date().toISOString());
    } catch {}
  };

  const errorMessage = hashError || (queryError === 'auth_failed' ? '로그인에 실패했습니다. 다시 시도해주세요.' : null);

  const handleOAuth = async (provider: 'google' | 'kakao' | 'apple') => {
    if (!canLogin) {
      setConsentNudge(true);
      return;
    }
    const scopes = provider === 'kakao' ? { scopes: 'account_email profile_nickname' } : {};
    rememberConsent();
    setOauthLoading(provider);
    // 시스템 브라우저로 넘어갔다가 취소하고 돌아온 경우 버튼이 계속 잠겨 있지 않게 한다
    setTimeout(() => setOauthLoading(null), 8000);

    if (isNative && provider !== 'kakao') {
      // 앱: 가능하면 브라우저 창 없이 OS 로그인 시트로 인증한다 (native-social-login.ts)
      const native = await nativeLogin(provider);
      if (native.status === 'cancelled') {
        setOauthLoading(null);
        return;
      }
      if (native.status === 'ok') {
        const { error } = await supabase.auth.signInWithIdToken({
          provider,
          token: native.token,
          nonce: native.nonce,
        });
        if (!error) {
          window.location.assign(redirect);
          return;
        }
        console.warn('[login] signInWithIdToken failed:', error.message);
      }
      // 'unavailable' / 'failed' → 아래 시스템 브라우저 방식으로 진행
    }

    if (isNative) {
      // 앱: Google 등은 내장 웹뷰 로그인을 차단하므로 시스템 브라우저에서 인증하고,
      // 커스텀 스킴으로 앱에 복귀한다. 복귀 처리는 native-init.ts 의 appUrlOpen 리스너.
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${NATIVE_APP_SCHEME}://callback?redirect=${encodeURIComponent(redirect)}`,
          skipBrowserRedirect: true,
          ...scopes,
        },
      });
      if (error || !data?.url) {
        setHashError('로그인을 시작하지 못했습니다. 다시 시도해주세요.');
        setOauthLoading(null);
        return;
      }
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url: data.url });
      return;
    }

    await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/callback?redirect=${encodeURIComponent(redirect)}`,
        ...scopes,
      },
    });
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-text-primary mb-2">로그인</h1>
          <p className="text-sm text-text-tertiary">소셜 계정으로 간편하게 시작하세요</p>
        </div>

        {errorMessage && (
          <div role="alert" className="mb-6 p-3 bg-danger-5 border border-danger/20 rounded-[var(--radius-md)] text-sm text-danger">
            {errorMessage}
          </div>
        )}

        <div
          className={`mb-5 space-y-1 rounded-[var(--radius-md)] ${
            consentNudge && !canLogin ? 'p-3 border border-danger bg-danger-5' : ''
          }`}
        >
          <label className="flex items-center gap-2.5 cursor-pointer min-h-11 border-b border-border">
            <input
              type="checkbox"
              checked={canLogin}
              onChange={(e) => setAgreeAll(e.target.checked)}
              className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)] cursor-pointer"
            />
            <span className="text-sm font-semibold text-text-primary">약관에 모두 동의합니다</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer min-h-11">
            <input
              type="checkbox"
              checked={agreeTerms}
              onChange={(e) => setAgreeTerms(e.target.checked)}
              className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)] cursor-pointer"
            />
            <span className="text-sm text-text-secondary">
              <span className="text-primary-active font-semibold">[필수]</span>{' '}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">
                이용약관
              </a>에 동의합니다
            </span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer min-h-11">
            <input
              type="checkbox"
              checked={agreePrivacy}
              onChange={(e) => setAgreePrivacy(e.target.checked)}
              className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)] cursor-pointer"
            />
            <span className="text-sm text-text-secondary">
              <span className="text-primary-active font-semibold">[필수]</span>{' '}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">
                개인정보처리방침
              </a>에 동의합니다
            </span>
          </label>
          {!canLogin && (
            <p
              role={consentNudge ? 'alert' : undefined}
              className={`text-xs ${consentNudge ? 'text-danger font-semibold' : 'text-text-secondary'}`}
            >
              {consentNudge
                ? '약관 동의에 체크한 뒤 로그인 버튼을 다시 눌러주세요.'
                : '약관에 동의한 뒤 로그인할 수 있습니다.'}
            </p>
          )}
        </div>
        <div className="space-y-3">
          {showApple && (
            <button
              onClick={() => handleOAuth('apple')}
              disabled={!!oauthLoading}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-black rounded-[var(--radius-md)] text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
                <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.73-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.21 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.15.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.31-.89-2.33-3.54zM14.18 6.1c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.58-2.57 1.32-.56.65-1.06 1.7-.93 2.7.98.08 1.98-.5 2.59-1.24z" />
              </svg>
              {oauthLoading === 'apple' ? '이동 중…' : 'Apple로 계속하기'}
            </button>
          )}
          <button
            onClick={() => handleOAuth('google')}
            disabled={!!oauthLoading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 border border-border rounded-[var(--radius-md)] hover:bg-surface-soft transition-colors text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            {oauthLoading === 'google' ? '이동 중…' : 'Google로 계속하기'}
          </button>

          <button
            onClick={() => handleOAuth('kakao')}
            disabled={!!oauthLoading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-[#FEE500] rounded-[var(--radius-md)] hover:bg-[#FDD800] transition-colors text-sm font-medium text-[#191919] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#FEE500]"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="#191919" aria-hidden="true">
              <path d="M12 3C6.48 3 2 6.36 2 10.44c0 2.62 1.75 4.93 4.38 6.24l-1.12 4.16a.37.37 0 00.56.4l4.83-3.2c.44.04.89.06 1.35.06 5.52 0 10-3.36 10-7.5S17.52 3 12 3z" />
            </svg>
            {oauthLoading === 'kakao' ? '이동 중…' : '카카오로 계속하기'}
          </button>
        </div>

        {/* 이메일 계정은 별도로 발급받은 경우에만 사용 — 기본은 접어 둔다 */}
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => setShowEmailForm((v) => !v)}
            aria-expanded={showEmailForm}
            className="min-h-11 px-3 text-sm text-text-secondary underline underline-offset-2"
          >
            이메일 계정으로 로그인
          </button>
        </div>
        {showEmailForm && (
          <form onSubmit={handleEmailLogin} className="space-y-2.5 mt-2">
            <p className="text-xs text-text-secondary">
              이메일 계정은 별도로 발급받은 경우에만 사용합니다. 계정이 없다면 위의 소셜 계정으로 바로 시작할 수 있습니다.
            </p>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="이메일"
              aria-label="이메일"
              autoComplete="email"
              className="w-full px-4 py-3 border border-border rounded-[var(--radius-md)] text-base focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호"
              aria-label="비밀번호"
              autoComplete="current-password"
              className="w-full px-4 py-3 border border-border rounded-[var(--radius-md)] text-base focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink"
            />
            {emailError && <p role="alert" className="text-sm text-danger">{emailError}</p>}
            <button
              type="submit"
              disabled={emailLoading || !email || !password}
              className="w-full px-4 py-3 bg-primary text-white rounded-[var(--radius-md)] text-sm font-bold hover:bg-primary-60 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {emailLoading ? '로그인 중...' : '이메일로 로그인'}
            </button>
            <p className="text-xs text-text-tertiary">
              비밀번호를 잊으셨다면{' '}
              <a href="/reset-password" className="underline text-text-secondary">비밀번호 재설정 안내</a>를 확인해 주세요.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}
