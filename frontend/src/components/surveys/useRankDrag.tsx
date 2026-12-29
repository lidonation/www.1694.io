import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '@/lib/motion';

type Lift = {
  id: number;
  option: number;
  box: DOMRect;
  x: number;
  y: number;
  list: HTMLElement;
  gap: number;
  rows: DOMRect[];
  top: number;
};
type Preview = { lift: Lift; slot: number; left: number; top: number };

export function useRankDrag(
  choices: number[],
  labels: string[],
  commit: (items: number[], option: number) => void,
) {
  const active = useRef<Lift | null>(null);
  const [view, setView] = useState<Preview | null>(null);
  const floating = useRef<HTMLDivElement>(null);
  const landing = useRef<{
    root: HTMLElement;
    positions: Map<string, DOMRect>;
    option: number;
  } | null>(null);
  function cancel() {
    const lift = active.current;
    const root = lift?.list.parentElement;
    if (lift && root && floating.current && !prefersReducedMotion()) {
      const positions = new Map<string, DOMRect>();
      root
        .querySelectorAll<HTMLElement>('[data-rank-item]')
        .forEach((row) =>
          positions.set(row.dataset.rankItem!, row.getBoundingClientRect()),
        );
      positions.set(
        String(lift.option),
        floating.current.getBoundingClientRect(),
      );
      landing.current = { root, positions, option: lift.option };
    }
    active.current = null;
    setView(null);
  }
  useLayoutEffect(() => {
    const pending = landing.current;
    if (view || !pending) return;
    landing.current = null;
    pending.root
      .querySelectorAll<HTMLElement>('[data-rank-item]')
      .forEach((row) => {
        const key = row.dataset.rankItem!;
        const from = pending.positions.get(key);
        if (!from || !row.animate) return;
        const to = row.getBoundingClientRect();
        const dx = from.left - to.left,
          dy = from.top - to.top;
        const dropped = key === String(pending.option);
        if (!dropped && !dx && !dy) return;
        row.animate(
          [
            {
              transform: `translate(${dx}px,${dy}px) scale(${dropped ? 1.015 : 1})`,
              boxShadow: dropped
                ? '0 12px 30px color-mix(in srgb, var(--overlay-scrim) 40%, transparent)'
                : 'none',
            },
            { transform: 'none', boxShadow: 'none' },
          ],
          {
            duration: dropped ? 340 : 230,
            easing: 'cubic-bezier(.18,.86,.27,1)',
          },
        );
      });
  }, [view]);
  const lifted = view?.lift;
  useLayoutEffect(() => {
    if (!lifted || prefersReducedMotion()) return;
    floating.current?.animate?.(
      [
        { scale: '1', opacity: 0.8 },
        { scale: '1.018', opacity: 1 },
      ],
      { duration: 170, fill: 'forwards', easing: 'ease-out' },
    );
  }, [lifted]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('resize', cancel);
    };
  }, []);
  function handleProps(option: number) {
    function matches(e: PointerEvent) {
      return (
        active.current?.id === e.pointerId && active.current.option === option
      );
    }
    return {
      onPointerDown(e: PointerEvent<HTMLSpanElement>) {
        const list = e.currentTarget
          .closest('[data-ranking-root]')
          ?.querySelector<HTMLElement>('[data-ranking]');
        const row = e.currentTarget.closest('li');
        if (!list || !row || active.current || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        active.current = {
          option,
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          box: row.getBoundingClientRect(),
          list,
          top: list.getBoundingClientRect().top,
          gap: parseFloat(getComputedStyle(list).rowGap) || 0,
          rows: Array.from(list.querySelectorAll('[data-ranked]'), (el) =>
            el.getBoundingClientRect(),
          ),
        };
      },
      onPointerMove(e: PointerEvent) {
        const lift = active.current;
        if (!lift || !matches(e)) return;
        const dx = e.clientX - lift.x,
          dy = e.clientY - lift.y;
        if (!view && Math.hypot(dx, dy) < 4) return;
        // Measure against the original slots, not the animated rows underneath the pointer.
        const y = e.clientY - lift.list.getBoundingClientRect().top + lift.top;
        const slot = lift.rows.filter(
          (box, i) => choices[i] !== option && y > box.top + box.height / 2,
        ).length;
        setView({
          lift,
          slot,
          left: lift.box.left + dx,
          top: lift.box.top + dy,
        });
      },
      onLostPointerCapture(e: PointerEvent) {
        if (matches(e)) cancel();
      },
      onPointerCancel(e: PointerEvent) {
        if (matches(e)) cancel();
      },
      onPointerUp(e: PointerEvent) {
        if (!matches(e)) return;
        cancel();
        if (!view || choices.indexOf(option) === view.slot) return;
        const items = choices.filter((x) => x !== option);
        items.splice(view.slot, 0, option);
        commit(items, option);
      },
    };
  }
  const original = view ? choices.indexOf(view.lift.option) : -1;
  const space = view ? view.lift.box.height + view.lift.gap : 0;
  function rowStyle(option: number) {
    if (!view) return;
    if (option === view.lift.option) return { opacity: 0 };
    const index = choices.indexOf(option);
    if (index < 0) return;
    const compact = index - Number(original >= 0 && original < index);
    return {
      transform: `translateY(${(compact + Number(compact >= view.slot) - index) * space}px)`,
    };
  }
  const offset =
    view?.lift.rows
      .filter((_, i) => i !== original)
      .slice(0, view.slot)
      .reduce((sum, row) => sum + row.height + view.lift.gap, 0) ?? 0;
  const placeholder = view && (
    <li
      data-rank-slot
      aria-hidden="true"
      className="border-action-primary text-action-primary bg-action-primary/10 px-space-4 rounded-medium pointer-events-none absolute inset-x-0 top-0 flex items-center justify-end border-2 border-dashed font-semibold motion-safe:transition-transform motion-safe:duration-200"
      style={{
        height: view.lift.box.height,
        transform: `translateY(${offset}px)`,
      }}
    >
      #{view.slot + 1}
    </li>
  );
  const preview =
    view &&
    createPortal(
      <div
        ref={floating}
        data-rank-preview
        aria-hidden="true"
        className="bg-surface-raised text-text-primary border-action-primary gap-space-3 px-space-3 rounded-medium pointer-events-none fixed top-0 left-0 z-[100] flex items-center border-2 font-semibold wrap-anywhere shadow-xl"
        style={{
          transformOrigin: `${view.lift.x - view.lift.box.left}px ${view.lift.y - view.lift.box.top}px`,
          width: view.lift.box.width,
          minHeight: view.lift.box.height,
          transform: `translate3d(${view.left}px,${view.top}px,0)`,
        }}
      >
        <span className="text-action-primary">⠿</span>
        <span>{labels[view.lift.option]}</span>
        <span className="text-action-primary ms-auto">#{view.slot + 1}</span>
      </div>,
      document.body,
    );
  return {
    handleProps,
    preview,
    rowStyle,
    placeholder,
    extraSpace: original < 0 ? space : 0,
  };
}
