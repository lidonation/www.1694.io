import { useCallback } from 'react';
import { growTiming, prefersReducedMotion } from '@/lib/motion';

/**
 * Children of the returned ref that carry `data-glide` keep their place on
 * screen when a sibling above them grows, shrinks or leaves, then glide to
 * their new one. Only `transform` moves, so nothing below is laid out per frame.
 * The ref goes on the direct child of the element that scrolls.
 */
export function useGlideOnReflow<T extends HTMLElement>() {
  return useCallback((root: T) => {
    const scroller = root.parentElement ?? root;
    const watched = new WeakSet<Element>();
    let tops = new Map<string, number>();
    let height = scroller.scrollHeight;
    let scrolled = scroller.scrollTop;
    const onScroll = () => {
      // With the list at a new height, this is the browser holding the
      // reader's place (scroll anchoring) or a list now too short to stay.
      if (scroller.scrollHeight === height) scrolled = scroller.scrollTop;
    };
    // The observer runs after layout and before paint, once however many
    // commits the frame held; a layout effect would also see half-built lists.
    const resize = new ResizeObserver(() => {
      const next = new Map<string, number>();
      const still = prefersReducedMotion();
      const held = scroller.scrollTop - scrolled;
      scrolled = scroller.scrollTop;
      height = scroller.scrollHeight;
      for (const el of root.querySelectorAll<HTMLElement>('[data-glide]')) {
        // One group can grow by what another loses, leaving the root's size be.
        if (!watched.has(el)) {
          watched.add(el);
          resize.observe(el);
        }
        const key = el.dataset.glide!;
        const top = el.offsetTop;
        const before = tops.get(key);
        next.set(key, top);
        if (before === undefined || still) continue;
        const distance = before - top + held;
        if (Math.abs(distance) >= 1) glide(el, distance);
      }
      tops = next;
    });
    resize.observe(root);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      resize.disconnect();
      scroller.removeEventListener('scroll', onScroll);
    };
  }, []);
}

function glide(el: HTMLElement, distance: number) {
  const style = getComputedStyle(el);
  // Start from where the reader sees it, even halfway through a glide.
  const moving =
    style.transform && style.transform !== 'none'
      ? new DOMMatrix(style.transform).m42
      : 0;
  const timing = growTiming(style);
  for (const running of el.getAnimations())
    if (running.id === 'glide') running.cancel();
  el.animate(
    [
      { transform: `translateY(${distance + moving}px)` },
      { transform: 'none' },
    ],
    { id: 'glide', ...timing },
  );
}
