'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Star, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { createClient } from '@/lib/supabase';
import Breadcrumb from '@/components/ui/Breadcrumb';
import Skeleton from '@/components/ui/Skeleton';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { formatDate } from '@/lib/utils';

interface SourcingReview {
  id: string;
  order_id: string;
  user_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  order?: { order_number: string; items: Array<{ title: string }> };
}

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<SourcingReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        window.location.href = '/login?redirect=/mypage/reviews';
        return;
      }
      const { data, error } = await supabase
        .from('sourcing_reviews')
        .select('*, order:sourcing_orders(order_number, items)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) setLoadError(true);
      if (data) setReviews(data as SourcingReview[]);
      setLoading(false);
    }
    load().catch(() => {
      setLoadError(true);
      setLoading(false);
    });
  }, []);

  const handleDelete = async (reviewId: string) => {
    const { error } = await supabase.from('sourcing_reviews').delete().eq('id', reviewId);
    if (error) {
      toast.error('리뷰를 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } else {
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      toast.success('리뷰가 삭제되었습니다.');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb items={[{ label: '마이페이지', href: '/mypage' }, { label: '리뷰 관리' }]} />

      <h1 className="text-2xl font-bold text-text-primary mt-6 mb-8">리뷰 관리</h1>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : loadError && !reviews.length ? (
        <p role="alert" className="text-sm text-error text-center py-16">리뷰를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
      ) : !reviews.length ? (
        <div className="text-center py-16">
          <Star className="w-12 h-12 text-muted-soft mx-auto mb-4" aria-hidden="true" />
          <p className="text-text-primary font-medium mb-1">작성한 리뷰가 없습니다</p>
          <p className="text-sm text-text-tertiary mb-5">배송이 완료된 주문의 상세 화면에서 리뷰를 남길 수 있습니다.</p>
          <Link
            href="/sourcing-orders"
            className="inline-flex items-center justify-center min-h-11 px-5 text-sm font-medium bg-canvas text-ink border border-ink hover:bg-surface-soft rounded-[var(--radius-sm)]"
          >
            주문 목록 보기
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <div key={review.id} className="bg-white border border-border rounded-[var(--radius-md)] p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium mb-1 line-clamp-2 break-words">
                    {review.order?.items?.[0]?.title || `주문 ${review.order?.order_number || ''}`}
                  </p>
                  <div className="flex items-center gap-0.5 mb-2" role="img" aria-label={`별점 ${review.rating}점 (5점 만점)`}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-4 h-4 ${i < review.rating ? 'text-ink fill-ink' : 'text-hairline'}`}
                      />
                    ))}
                  </div>
                  {review.comment && <p className="text-sm text-text-secondary whitespace-pre-wrap break-words">{review.comment}</p>}
                  <p className="text-xs text-text-tertiary mt-2">{formatDate(review.created_at)}</p>
                </div>
                <button
                  type="button"
                  aria-label="리뷰 삭제"
                  onClick={() => setDeleteTarget(review.id)}
                  className="w-11 h-11 -mr-3 -mt-2 shrink-0 flex items-center justify-center text-text-tertiary hover:text-danger transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="리뷰 삭제" size="sm">
        <p className="text-sm text-text-secondary mb-5">이 리뷰를 삭제할까요? 삭제한 리뷰는 되돌릴 수 없습니다.</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setDeleteTarget(null)}>취소</Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => {
              if (deleteTarget) handleDelete(deleteTarget);
              setDeleteTarget(null);
            }}
          >
            삭제
          </Button>
        </div>
      </Modal>
    </div>
  );
}
