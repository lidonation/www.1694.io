'use client';
import { useEffect, type RefObject } from 'react';
export function useEndlessPaging({
  older,
  newer,
  olderEnabled,
  newerEnabled,
  load,
  margin = '0px',
}: {
  older: RefObject<HTMLElement | null>;
  newer: RefObject<HTMLElement | null>;
  olderEnabled: boolean;
  newerEnabled: boolean;
  load: (direction: 'older' | 'newer') => unknown;
  margin?: string;
}) {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            observer.unobserve(entry.target);
            void load(entry.target === older.current ? 'older' : 'newer');
          }
      },
      { rootMargin: margin },
    );
    if (olderEnabled && older.current) observer.observe(older.current);
    if (newerEnabled && newer.current) observer.observe(newer.current);
    return () => observer.disconnect();
  }, [older, newer, olderEnabled, newerEnabled, load, margin]);
}
