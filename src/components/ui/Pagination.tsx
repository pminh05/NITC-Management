import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Phân trang phía giao diện cho một danh sách đã lọc.
 * `resetKey` đổi (đổi bộ lọc, ô tìm kiếm...) thì quay về trang 1. Cỡ trang được nhớ theo `storageKey`.
 */
export function usePagination<T>(items: T[], options: { pageSizes: number[]; storageKey: string; resetKey?: unknown }) {
  const { pageSizes, storageKey, resetKey } = options;
  const [pageSize, setPageSizeState] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(`nitc_page_size_${storageKey}`));
      if (pageSizes.includes(saved)) return saved;
    } catch {
      // trình duyệt chặn localStorage: dùng cỡ mặc định
    }
    return pageSizes[0];
  });
  const [page, setPage] = useState(1);

  useEffect(() => setPage(1), [resetKey]);

  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const pageItems = useMemo(() => items.slice(start, start + pageSize), [items, start, pageSize]);

  const setPageSize = (size: number) => {
    setPageSizeState(size);
    setPage(1);
    try {
      localStorage.setItem(`nitc_page_size_${storageKey}`, String(size));
    } catch {
      // bỏ qua
    }
  };

  return { pageItems, page: current, setPage, pageSize, setPageSize, pageSizes, total, pageCount, start };
}

/** Dãy số trang gọn: 1 … 4 5 6 … 12 */
function pageList(page: number, count: number): (number | '…')[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const set = new Set([1, count, page - 1, page, page + 1].filter((p) => p >= 1 && p <= count));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - (sorted[i - 1] as number) > 1) out.push('…');
    out.push(p);
  });
  return out;
}

export const Pagination: React.FC<{
  page: number;
  pageCount: number;
  pageSize: number;
  pageSizes: number[];
  total: number;
  start: number;
  unit?: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  className?: string;
  /** Khung hẹp (thanh bên): luôn xếp hai hàng */
  compact?: boolean;
}> = ({ page, pageCount, pageSize, pageSizes, total, start, unit = 'mục', onPageChange, onPageSizeChange, className = '', compact = false }) => {
  if (total <= pageSizes[0]) return null;
  const end = Math.min(start + pageSize, total);
  const go = (p: number) => {
    onPageChange(p);
  };
  const btn =
    'inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-[13px] tabular-nums transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <nav
      aria-label="Phân trang"
      className={`flex flex-col items-center justify-between gap-3 text-[13px] text-muted ${compact ? '' : 'sm:flex-row'} ${className}`}
    >
      <div className="flex items-center gap-3">
        <span className="tabular-nums">
          {start + 1}–{end} / {total} {unit}
        </span>
        <label className="flex items-center gap-1.5">
          <span className="sr-only sm:not-sr-only">Mỗi trang</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-8 rounded-lg border border-border bg-surface px-2 text-[13px] text-fg-2 focus:border-primary focus:outline-none cursor-pointer"
          >
            {pageSizes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={`${btn} text-fg-2 hover:bg-surface-2`} onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Trang trước">
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        {pageList(page, pageCount).map((p, i) =>
          p === '…' ? (
            <span key={`gap-${i}`} className="px-1 text-muted" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => go(p)}
              aria-current={p === page ? 'page' : undefined}
              aria-label={`Trang ${p}`}
              className={`${btn} ${p === page ? 'bg-primary font-semibold text-white' : 'text-fg-2 hover:bg-surface-2'}`}
            >
              {p}
            </button>
          )
        )}
        <button type="button" className={`${btn} text-fg-2 hover:bg-surface-2`} onClick={() => go(page + 1)} disabled={page >= pageCount} aria-label="Trang sau">
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
};
