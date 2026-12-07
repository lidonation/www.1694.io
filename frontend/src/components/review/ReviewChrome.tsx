'use client';

import { useEffect, type ReactNode } from 'react';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/ui/Breadcrumbs';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { loadFailedBody, sectionLabels } from '@/lib/reviewCopy';
import { reviewPath, type ReviewSection } from '@/lib/reviewRoutes';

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
    { label: 'Review', href: reviewPath() },
    item
      ? { label: sectionLabels[section], href: reviewPath(section) }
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

/** An item that could not be read: its crumbs, then Try again. */
export function ItemLoadFailed({
  section,
  crumb,
  title,
  onRetry,
}: {
  section: ReviewSection;
  crumb: string;
  title: string;
  onRetry: () => void;
}) {
  return (
    <>
      <ReviewCrumbs section={section} item={crumb} />
      <StatePanel
        headingLevel={1}
        title={title}
        actions={[
          { variant: 'secondary', onClick: onRetry, children: 'Try again' },
        ]}
      >
        {loadFailedBody}
      </StatePanel>
    </>
  );
}

/** An item that left its queue (decided, or never there): its crumbs and the way back. */
export function ItemGone({
  section,
  crumb,
  title,
  children,
}: {
  section: ReviewSection;
  crumb: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <ReviewCrumbs section={section} item={crumb} />
      <StatePanel
        headingLevel={1}
        title={title}
        actions={[
          {
            variant: 'secondary',
            href: reviewPath(section),
            children: 'Back to the queue',
          },
        ]}
      >
        {children}
      </StatePanel>
    </>
  );
}
