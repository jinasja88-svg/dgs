import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: '회원가입' };

export default function SignupPage() {
  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="w-full max-w-sm text-center">
        <h1 className="text-2xl font-bold text-text-primary mb-4">회원가입</h1>
        <p className="text-sm text-text-tertiary mb-8 break-keep">
          딸깍소싱은 별도 가입 절차 없이 Google · 카카오 계정으로 바로 시작할 수 있습니다.
        </p>
        <Link
          href="/login"
          className="inline-flex items-center justify-center h-12 px-6 bg-primary text-white font-medium rounded-[var(--radius-sm)] hover:bg-primary-60 transition-colors"
        >
          로그인하고 시작하기
        </Link>
      </div>
    </div>
  );
}
