'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Headphones } from 'lucide-react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Breadcrumb from '@/components/ui/Breadcrumb';
import { openSupportChat } from '@/lib/support-chat';

export default function ContactPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);
    const form = e.currentTarget;
    const fd = new FormData(form);
    const field = (key: string) => String(fd.get(key) || '').trim();
    const contactLines = [
      `이름: ${field('name')}`,
      `이메일: ${field('email')}`,
      field('phone') && `연락처: ${field('phone')}`,
    ].filter(Boolean);

    try {
      const res = await fetch('/api/cs/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'other',
          title: field('subject'),
          content: `${contactLines.join('\n')}\n\n${field('message')}`,
        }),
      });
      if (res.status === 401) {
        toast.error('문의 접수는 로그인 후 이용할 수 있습니다.');
        window.location.href = '/login?redirect=/contact';
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || '문의 접수에 실패했습니다. 잠시 후 다시 시도해주세요.');
        return;
      }
      toast.success('문의가 접수되었습니다. 답변은 마이페이지 > 1:1 문의에서 확인할 수 있습니다.');
      form.reset();
    } catch {
      toast.error('네트워크 오류로 문의를 접수하지 못했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };


  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <Breadcrumb items={[{ label: '홈', href: '/' }, { label: '문의하기' }]} />

      <h1 className="text-2xl sm:text-3xl font-bold text-text-primary mt-6 mb-2">문의하기</h1>
      <p className="text-text-tertiary mb-5 break-keep">
        빠른 답변이 필요하시면 실시간 상담을, 그 외에는 아래 양식을 이용해 주세요.
        양식 문의는 로그인 후 접수할 수 있으며, 답변은 마이페이지 &gt; 1:1 문의에서 확인할 수 있습니다.
      </p>

      <button
        type="button"
        onClick={openSupportChat}
        className="flex items-center gap-2 mb-8 px-4 min-h-12 w-full sm:w-auto justify-center bg-primary-5 text-primary-active text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-primary/10 transition-colors"
      >
        <Headphones className="w-4 h-4" />
        실시간 상담 시작하기
      </button>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label="이름" name="name" required autoComplete="name" placeholder="홍길동" />
          <Input label="이메일" name="email" type="email" required autoComplete="email" placeholder="email@example.com" />
        </div>
        <Input label="연락처 (선택)" name="phone" type="tel" autoComplete="tel" placeholder="010-0000-0000" />
        <Input label="제목" name="subject" required maxLength={100} placeholder="문의 제목을 입력해 주세요" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="contact-message" className="text-sm font-medium text-muted">내용</label>
          <textarea
            id="contact-message"
            name="message"
            required
            rows={6}
            placeholder="문의 내용을 자세히 작성해 주세요"
            className="w-full px-3.5 py-3 border border-hairline rounded-[var(--radius-sm)] text-base text-ink bg-canvas resize-none focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink placeholder:text-muted-soft"
          />
        </div>
        <Button type="submit" isLoading={isSubmitting} size="lg" className="w-full">
          문의 보내기
        </Button>
      </form>
    </div>
  );
}
