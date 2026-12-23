import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
}

export default function Breadcrumb({ items }: BreadcrumbProps) {
  return (
    <nav aria-label="현재 위치" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-text-tertiary">
      {items.map((item, index) => (
        <span key={index} className="flex items-center gap-1.5 min-w-0">
          {index > 0 && <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />}
          {item.href ? (
            <Link href={item.href} className="hover:text-primary transition-colors">
              {item.label}
            </Link>
          ) : (
            <span aria-current="page" className="text-text-primary font-medium truncate max-w-[60vw] sm:max-w-xs">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
