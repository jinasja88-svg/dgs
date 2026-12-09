'use client';

import { useEffect, useState } from 'react';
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
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('sourcing_reviews')
        .select('*, order:sourcing_orders(order_number, items)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (data) setReviews(data as SourcingReview[]);
      setLoading(false);
    }
    load();
  }, []);

  const handleDelete = async (reviewId: string) => {
    const { error } = await supabase.from('sourcing_reviews').delete().eq('id', reviewId);
    if (error) {
      toast.error('삭제에 실패했습니다.');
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
      ) : !reviews.length ? (
        <p className="text-text-tertiary text-center py-20">작성한 리뷰가 없습니다.</p>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <div key={review.id} className="bg-white border border-border rounded-[var(--radius-md)] p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-medium mb-1">
                    {review.order?.items?.[0]?.title || `주문 ${review.order?.order_number || ''}`}
                  </p>
                  <div className="flex items-center gap-1 mb-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-4 h-4 ${i < review.rating ? 'text-yellow-400 fill-yellow-400' : 'text-gray-200'}`}
                      />
                    ))}
                  </div>
                  {review.comment && <p className="text-sm text-text-secondary">{review.comment}</p>}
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
          <Button variant="tertiary" className="flex-1" onClick={() => setDeleteTarget(null)}>취소</Button>
          <Button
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
