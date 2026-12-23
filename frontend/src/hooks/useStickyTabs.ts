import { useLayoutEffect, useRef } from 'react';

const HEIGHT = '--sticky-tabs-height';

/** Height (px) of the section tabs held at the top of this page; 0 without any. */
export const stickyTabsHeight = () =>
  parseFloat(document.documentElement.style.getPropertyValue(HEIGHT)) || 0;

/**
 * Publishes the tabs' height, so whatever else sticks sits below them and
 * scrolling to a heading or focused control does not leave it behind them.
 */
export function useStickyTabs<T extends HTMLElement>() {
  const tabs = useRef<T>(null);
  useLayoutEffect(() => {
    const node = tabs.current;
    if (!node) return;
    const page = document.documentElement.style;
    const measure = () =>
      page.setProperty(HEIGHT, `${node.getBoundingClientRect().height}px`);
    measure();
    const resize =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(measure);
    resize?.observe(node);
    return () => {
      resize?.disconnect();
      page.removeProperty(HEIGHT);
    };
  }, []);
  return tabs;
}
