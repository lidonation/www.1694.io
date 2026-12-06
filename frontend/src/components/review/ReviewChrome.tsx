'use client';

import { useEffect, type ReactNode } from 'react';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/ui/Breadcrumbs';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { sectionLabels } from '@/lib/reviewCopy';
import type { ReviewSection } from '@/services/requests/reviewer';

export const reviewTitle = (title: string) => `${title} · Review · 1694.io`;

export function ReviewLoading() {
  return (
    <div className="base_container py-space-6" lang="en">
      <LoadingPlaceholder label="Loading…">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40" />
      </LoadingPlaceholder>
    </div>
  );
}

/** Home / Review / Queue (/ item); the first crumb is dropped on a phone, as on page 28. */
export function ReviewCrumbs({
  section,
  item,
}: {
  section: ReviewSection;
  item?: string;
}) {
  const rest: BreadcrumbItem[] = [
    { label: 'Review', href: '/review' },
    item
      ? { label: sectionLabels[section], href: `/review/${section}` }
      : { label: sectionLabels[section] },
    ...(item ? [{ label: item, sourceLanguage: 'und' }] : []),
  ];
  return (
    <Breadcrumbs
      items={[{ label: 'Home', href: '/', hideOnPhone: true }, ...rest]}
    />
  );
}

/** Sets the browser title once the item's own title is known. */
export function useReviewTitle(title: string | null) {
  useEffect(() => {
    if (title) document.title = reviewTitle(title);
  }, [title]);
}

/** A list's loading, failed and empty states (spec 18 section 5). */
export function ListStates({
  failed,
  loading,
  onRetry,
  failedCopy,
  children,
}: {
  failed: boolean;
  loading: boolean;
  onRetry: () => void;
  failedCopy: { title: string; body: string };
  children: ReactNode;
}) {
  if (loading)
    return (
      <LoadingPlaceholder label="Loading…">
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-14" />
        ))}
      </LoadingPlaceholder>
    );
  if (failed)
    return (
      <StatePanel
        headingLevel={2}
        title={failedCopy.title}
        actions={[
          { variant: 'secondary', onClick: onRetry, children: 'Try again' },
        ]}
      >
        {failedCopy.body}
      </StatePanel>
    );
  return <>{children}</>;
}
