import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: '비밀번호 재설정' };

export default function ResetPasswordPage() {
  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4">
      <div className="w-full max-w-sm text-center">
        <h1 className="text-2xl font-bold text-text-primary mb-4">비밀번호 재설정</h1>
        <p className="text-sm text-text-tertiary mb-8 break-keep leading-relaxed">
          Google · 카카오로 가입한 계정은 딸깍소싱에 비밀번호가 없습니다.
          해당 서비스에서 비밀번호를 변경해 주세요.<br />
          이메일 계정의 비밀번호를 잊으셨다면 <Link href="/contact" className="underline text-text-primary">고객센터</Link>로 문의해 주세요.
        </p>
        <Link
          href="/login"
          className="inline-flex items-center justify-center h-12 px-6 bg-primary text-white font-medium rounded-[var(--radius-sm)] hover:bg-primary-60 transition-colors"
        >
          로그인으로 돌아가기
        </Link>
      </div>
    </div>
  );
}
