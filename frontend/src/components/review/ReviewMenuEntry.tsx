'use client';

import { menuCopy } from '@/lib/reviewMenuCopy';
import { useReviewCounts } from './useReview';

/**
 * What waits for a reviewer, for the account menu: null for everyone the
 * review API answers 404, and for any failure, which shows nothing and no
 * error (spec 18 decision 1).
 */
export function useReviewMenu(signedIn: boolean) {
  const counts = useReviewCounts(signedIn);
  return signedIn && counts.data ? counts.data.total : null;
}

/** "Review", "9 waiting" and the line that says who sees it. English only (decision 13). */
export function ReviewMenuText({ waiting }: { waiting: number }) {
  return (
    <span lang="en" className="flex w-full min-w-0 flex-col">
      <span className="gap-space-3 flex items-center justify-between">
        <span>{menuCopy.item}</span>{' '}
        <span className="type-caption-strong text-text-secondary">
          {menuCopy.waiting(waiting)}
        </span>
      </span>{' '}
      <span className="type-caption text-text-secondary">{menuCopy.line}</span>
    </span>
  );
}
