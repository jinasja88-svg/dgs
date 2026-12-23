import { Package } from 'lucide-react';
import { cn } from '@/lib/utils';

/** 주문 상품 썸네일 — 1688(alicdn) 이미지는 프록시를 거치고, 이미지가 없으면 아이콘을 보여준다 */
export default function OrderItemImage({ src, className }: { src?: string | null; className?: string }) {
  const url = src && /alicdn\.com|1688\.com\/img/.test(src) ? `/api/image-proxy?url=${encodeURIComponent(src)}` : src;
  return (
    <div className={cn('flex-shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-surface-soft flex items-center justify-center', className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
      ) : (
        <Package className="w-5 h-5 text-text-tertiary" aria-hidden="true" />
      )}
    </div>
  );
}
