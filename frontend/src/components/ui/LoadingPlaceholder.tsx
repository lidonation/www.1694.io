import type { LoadingPlaceholderProps, SkeletonProps } from './feedback.types';
import { cx } from './classes';

export type { LoadingPlaceholderProps, SkeletonProps } from './feedback.types';

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      data-skeleton=""
      className={cx('bg-border-subtle rounded', className)}
    />
  );
}

export function LoadingPlaceholder({
  label,
  children,
}: LoadingPlaceholderProps) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p role="status" className="type-body-small text-text-secondary">
        {label}
      </p>
      <div aria-hidden="true" className="flex flex-col gap-4">
        {children}
      </div>
    </div>
  );
}
