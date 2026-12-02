'use client';
import { useEffect, useRef } from 'react';
import { shortestColumns } from '@/lib/shortestColumns';

export function useShortestColumns() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const wide = window.matchMedia('(min-width: 96rem)');
    let frame = 0;
    const layout = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const cards = Array.from(element.children).filter(
          (child): child is HTMLElement => child instanceof HTMLElement,
        );
        if (!wide.matches) {
          delete element.dataset.measured;
          cards.forEach((card) => {
            card.style.removeProperty('grid-column');
            card.style.removeProperty('grid-row');
          });
          return;
        }
        const positions = shortestColumns(
          cards.map((card) => card.getBoundingClientRect().height),
          Number.parseFloat(getComputedStyle(element).columnGap) || 24,
        );
        positions.forEach(({ column, top, height }, index) => {
          cards[index].style.gridColumn = String(column);
          cards[index].style.gridRow =
            `${top + 1} / span ${Math.max(1, height)}`;
        });
        element.dataset.measured = '';
      });
    };
    const observer = new ResizeObserver(layout);
    const observe = () => {
      observer.disconnect();
      observer.observe(element);
      Array.from(element.children).forEach((card) => observer.observe(card));
      layout();
    };
    const mutations = new MutationObserver(observe);
    mutations.observe(element, { childList: true });
    wide.addEventListener('change', layout);
    observe();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mutations.disconnect();
      wide.removeEventListener('change', layout);
    };
  }, []);
  return ref;
}
