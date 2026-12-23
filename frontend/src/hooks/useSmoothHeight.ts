'use client';
import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

/** Glides a box to its new height when its content grows or shrinks. */
export function useSmoothHeight<
  Box extends HTMLElement,
  Content extends HTMLElement,
>() {
  const box = useRef<Box>(null);
  const content = useRef<Content>(null);
  useEffect(() => {
    const outer = box.current;
    const inner = content.current;
    if (!outer?.animate || !inner || typeof ResizeObserver === 'undefined')
      return;
    let animation: Animation | undefined;
    let width = outer.offsetWidth;
    let height = outer.offsetHeight;
    const observer = new ResizeObserver(() => {
      const from =
        animation?.playState === 'running' ? outer.offsetHeight : height;
      animation?.cancel();
      const resized = outer.offsetWidth !== width;
      width = outer.offsetWidth;
      height = outer.offsetHeight;
      if (resized || prefersReducedMotion() || from === height) return;
      animation = outer.animate(
        [
          { height: `${from}px`, overflow: 'clip' },
          { height: `${height}px`, overflow: 'clip' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    });
    observer.observe(inner);
    return () => {
      observer.disconnect();
      animation?.cancel();
    };
  }, []);
  return { box, content };
}
