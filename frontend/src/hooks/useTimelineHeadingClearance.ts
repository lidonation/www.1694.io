'use client';
import { useEffect, type FocusEventHandler, type RefObject } from 'react';
import { stickyTabsHeight } from './useStickyTabs';

export function useTimelineHeadingClearance(
  root: RefObject<HTMLElement | null>,
  revision: unknown,
): FocusEventHandler<HTMLElement> {
  useEffect(() => {
    const headings = root.current?.querySelectorAll<HTMLElement>(
      '[data-epoch-header]',
    );
    if (!headings?.length) return;
    const page = document.documentElement;
    const previous = page.style.scrollPaddingTop;
    const measure = () => {
      const height = Math.max(
        64,
        ...Array.from(headings, (h) => h.getBoundingClientRect().height),
      );
      page.style.scrollPaddingTop = `${height + 16 + stickyTabsHeight()}px`;
    };
    measure();
    const resize =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(measure);
    headings.forEach((h) => resize?.observe(h));
    return () => {
      resize?.disconnect();
      page.style.scrollPaddingTop = previous;
    };
  }, [root, revision]);
  return (event) => {
    const element = event.target as HTMLElement;
    if (!element.closest('[data-entry-id]')) return;
    const clearance =
      parseFloat(document.documentElement.style.scrollPaddingTop) || 80;
    const top = element.getBoundingClientRect().top;
    if (top < clearance)
      window.scrollBy({ top: top - clearance, behavior: 'instant' });
  };
}
