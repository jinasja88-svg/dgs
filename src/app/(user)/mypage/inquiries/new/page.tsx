'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Breadcrumb from '@/components/ui/Breadcrumb';
import Button from '@/components/ui/Button';
import { getSourcingStatusLabel } from '@/lib/utils';
import type { CSInquiryCategory, SourcingOrder } from '@/types';

const BREADCRUMB = [
  { label: '마이페이지', href: '/mypage' },
  { label: '1:1 문의', href: '/mypage/inquiries' },
  { label: '문의 작성' },
];

const CATEGORY_OPTIONS: { value: CSInquiryCategory; label: string }[] = [
  { value: 'order', label: '주문' },
  { value: 'shipping', label: '배송' },
  { value: 'return', label: '반품·교환' },
  { value: 'product', label: '상품' },
  { value: 'payment', label: '결제' },
  { value: 'other', label: '기타' },
];

const SELECT_CLASS =
  'w-full px-3.5 py-3 border border-hairline rounded-[var(--radius-sm)] text-base text-ink bg-canvas placeholder:text-muted-soft focus:outline-none focus:border-ink focus:ring-1 focus:ring-ink';

const LABEL_CLASS = 'block text-sm font-medium text-muted mb-1.5';

export default function NewInquiryPage() {
  const router = useRouter();

  const [category, setCategory] = useState<CSInquiryCategory | ''>('');
  const [orderId, setOrderId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { data: orders } = useQuery<SourcingOrder[]>({
    queryKey: ['my-orders-for-inquiry'],
    // 오류 응답({ error })이 와도 선택 목록이 깨지지 않게 배열만 쓴다
    queryFn: async () => {
      const r = await fetch('/api/sourcing/orders');
      const json = r.ok ? await r.json() : [];
      return Array.isArray(json) ? json : [];
    },
  });

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!category) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/cs/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          ...(orderId ? { order_id: orderId } : {}),
          title,
          content,
        }),
      });

      if (!res.ok) throw new Error('문의 접수에 실패했습니다.');

      toast.success('문의가 접수되었습니다');
      router.push('/mypage/inquiries');
    } catch {
      toast.error('문의를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb items={BREADCRUMB} />

      <h1 className="text-2xl font-bold text-text-primary mt-6 mb-8">문의 작성</h1>

      <form onSubmit={handleSubmit}>
        <div className="bg-white border border-border rounded-[var(--radius-lg)] p-4 sm:p-5 space-y-5">
          {/* Category */}
          <div>
            <label htmlFor="inquiry-category" className={LABEL_CLASS}>
              문의 유형 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <select
              id="inquiry-category"
              required
              value={category}
              onChange={(e) => setCategory(e.target.value as CSInquiryCategory)}
              className={SELECT_CLASS}
            >
              <option value="">유형을 선택하세요</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Related order (optional) */}
          <div>
            <label htmlFor="inquiry-order" className={LABEL_CLASS}>
              관련 주문 <span className="text-text-tertiary font-normal">(선택)</span>
            </label>
            <select
              id="inquiry-order"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">선택 안 함</option>
              {orders?.map((order) => (
                <option key={order.id} value={order.id}>
                  {order.order_number} · {getSourcingStatusLabel(order.status)}
                </option>
              ))}
            </select>
          </div>

          {/* Title */}
          <div>
            <label htmlFor="inquiry-title" className={LABEL_CLASS}>
              제목 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="inquiry-title"
              required
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="제목을 입력하세요"
              className={SELECT_CLASS}
            />
          </div>

          {/* Content */}
          <div>
            <label htmlFor="inquiry-content" className={LABEL_CLASS}>
              내용 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <textarea
              id="inquiry-content"
              required
              rows={6}
              maxLength={1000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="문의 내용을 자세히 입력해 주세요"
              className={`${SELECT_CLASS} resize-none`}
            />
            <p className="text-xs text-text-tertiary text-right mt-1">
              {content.length}/1000
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6 [&>button]:flex-1 sm:[&>button]:flex-none [&>button]:min-h-11">
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => router.push('/mypage/inquiries')}
            disabled={isSubmitting}
          >
            취소
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
            disabled={isSubmitting}
          >
            문의 보내기
          </Button>
        </div>
      </form>
    </div>
  );
}
