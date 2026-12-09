'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

// Matches the two-column breakpoint of the proposal and treasury entity readers.
const query = '(min-width: 1024px)';
function subscribe(notify: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
const desktop = () => window.matchMedia(query).matches;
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
  const together = useSyncExternalStore(subscribe, desktop, stacked);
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
