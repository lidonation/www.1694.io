'use client';
import { useEffect, useEffectEvent, useRef } from 'react';

type Direction = 'up' | 'down';
interface PagedScrollOptions<T extends HTMLElement> {
  next: (direction: Direction) => void;
  rowCount: number;
  hasMore: Record<Direction, boolean>;
  onScroll?: (element: T) => void;
}

/** Native replacement for the React-18-only scroll hook. One request per edge/batch. */
export function usePagedScroll<T extends HTMLElement>(
  options: PagedScrollOptions<T>,
) {
  const ref = useRef<T | null>(null);
  const previousTop = useRef(0);
  const requested = useRef<Partial<Record<Direction, number>>>({});
  const onScroll = useEffectEvent((element: T) => {
    const top = element.scrollTop;
    const direction: Direction = top >= previousTop.current ? 'down' : 'up';
    previousTop.current = top;
    options.onScroll?.(element);
    const atEdge =
      direction === 'up'
        ? top <= 32
        : top + element.clientHeight >= element.scrollHeight - 32;
    if (
      !atEdge ||
      !options.hasMore[direction] ||
      !options.rowCount ||
      requested.current[direction] === options.rowCount
    )
      return;
    requested.current[direction] = options.rowCount;
    options.next(direction);
  });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const listener = () => onScroll(element);
    element.addEventListener('scroll', listener, { passive: true });
    return () => element.removeEventListener('scroll', listener);
  }, []);
  return ref;
}
