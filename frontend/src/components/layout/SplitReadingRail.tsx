'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { screenQuery } from '@/lib/screenQuery';

// Matches the two-column breakpoint of the proposal and treasury entity readers.
const twoColumns = screenQuery('(min-width: 1024px)');
const stacked = () => false;

/**
 * In one column the opening card precedes the article and sources follow it
 * (including keyboard/reader order). In two columns both ends must live in
 * ONE sticky box, or their grid rows release them early or they overlap.
 */
export function SplitReadingRail({
  children: [opening, article, sources],
  className,
}: {
  children: [ReactNode, ReactNode, ReactNode];
  className: string;
}) {
  const together = useSyncExternalStore(
    twoColumns.subscribe,
    twoColumns.matches,
    stacked,
  );
  return (
    <>
      <div data-reading-rail="" className={className}>
        {opening}
        {together && sources}
      </div>
      {article}
      {!together && sources}
    </>
  );
}
