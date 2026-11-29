import type { CSSProperties } from 'react';

/**
 * A placeholder in the shape of what is loading, so the page does not jump
 * when it arrives. Announced once to screen readers through `label`.
 */
export function Skeleton({ lines = 3, label = 'Loading', className = '' }: { lines?: number; label?: string; className?: string }) {
  return (
    <div className={`skeleton ${className}`} role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton-line" style={{ '--w': i === lines - 1 ? '62%' : '100%' } as CSSProperties} />
      ))}
    </div>
  );
}

export function SkeletonBlock({ height, label = 'Loading' }: { height: number | string; label?: string }) {
  return <div className="skeleton-block" style={{ height }} role="status" aria-label={label} />;
}

/** The shape of an app page while its code loads: a title, a line of text and two panels. */
export function PageSkeleton() {
  return (
    <div className="page-skeleton" role="status" aria-label="Loading the page">
      <span className="skeleton-line skeleton-title" />
      <span className="skeleton-line" style={{ '--w': '48%' } as CSSProperties} />
      <div className="page-skeleton-grid">
        <span className="skeleton-block" />
        <span className="skeleton-block" />
      </div>
    </div>
  );
}
