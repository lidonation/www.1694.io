import { useEffect, useRef } from 'react';

/** `inset` is a fixed header height (px) the aside must hold below. */
export function useStickyAside(visible: boolean, inset = 0) {
  const column = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = column.current;
    if (!visible || !node) return;
    const gap = 24;
    const top = inset + gap;
    let lastScroll = window.scrollY;
    let offset = top;
    let frame = 0;
    const update = () => {
      const bottom = Math.min(
        top,
        window.innerHeight - node.getBoundingClientRect().height - gap,
      );
      // A tall aside scrolls with the document between its top and bottom holds.
      offset = Math.max(
        bottom,
        Math.min(top, offset + lastScroll - window.scrollY),
      );
      lastScroll = window.scrollY;
      node.style.setProperty('--sticky-aside-top', `${offset}px`);
    };
    const scroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          update();
        });
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', scroll, { passive: true });
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', scroll);
      cancelAnimationFrame(frame);
    };
  }, [visible, inset]);
  return column;
}
