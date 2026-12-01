import { useEffect, useRef } from 'react';

export function useStickyAside(visible: boolean) {
  const column = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = column.current;
    if (!visible || !node) return;
    const gap = 24;
    let lastScroll = window.scrollY;
    let offset = gap;
    let frame = 0;
    const update = () => {
      const bottom = Math.min(
        gap,
        window.innerHeight - node.getBoundingClientRect().height - gap,
      );
      // A tall aside scrolls with the document between its top and bottom holds.
      offset = Math.max(
        bottom,
        Math.min(gap, offset + lastScroll - window.scrollY),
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
  }, [visible]);
  return column;
}
