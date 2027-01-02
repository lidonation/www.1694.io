/**
 * Liquid growth: when a `[data-grow]` region changes height (a placeholder
 * swaps for content, a page of results arrives), its box eases from the old
 * height to the new one instead of jumping. Timing comes from the global
 * `--motion-grow-*` tokens in globals.css so every region moves the same way.
 */

import { growTiming, prefersReducedMotion } from './motion';

export const GROW_SELECTOR = '[data-grow]';

/** Smaller changes than this are layout noise, not growth. */
const MIN_DELTA = 1;

type GrowState = {
  height: number;
  width: number;
  path: string;
  animation: Animation | null;
};

/**
 * The height the region's content wants, measured from its children so the
 * value never depends on the box itself. Reading `scrollHeight` while the box
 * is held mid-animation returns the held height when content is shorter, so a
 * shrink fed its own animated height back as the new target and the footer
 * below shook frame after frame.
 */
export function naturalHeight(el: HTMLElement): number {
  const box = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  let bottom = box.top + (Number.parseFloat(style.paddingTop) || 0);
  for (const child of Array.from(el.children)) {
    const rect = child.getBoundingClientRect();
    const margin = Number.parseFloat(getComputedStyle(child).marginBottom) || 0;
    bottom = Math.max(bottom, rect.bottom + margin);
  }
  return (
    bottom -
    box.top +
    (Number.parseFloat(style.paddingBottom) || 0) +
    (Number.parseFloat(style.borderBottomWidth) || 0)
  );
}

/**
 * Decide whether a size change should animate. Width changes (resize, rotate,
 * the mobile URL bar), route changes and shrinks land instantly; only
 * same-page growth flows. Easing a shrink drags the footer up under the
 * reader's thumb, which reads as jitter rather than motion.
 */
export function shouldAnimate(
  previous: { height: number; width: number; path: string },
  next: { height: number; width: number; path: string },
): boolean {
  if (previous.path !== next.path) return false;
  if (Math.abs(previous.width - next.width) >= MIN_DELTA) return false;
  return next.height - previous.height >= MIN_DELTA;
}

const regionAround = (el: Element) =>
  el.parentElement?.closest<HTMLElement>(GROW_SELECTOR);

/** Watch every `[data-grow]` region under `root`, now and as routes add more. */
export function startLiquidGrowth(root: HTMLElement = document.body) {
  const states = new WeakMap<HTMLElement, GrowState>();

  const sync = (el: HTMLElement, beforeLayout = false) => {
    if (!el.isConnected) return;
    const height = naturalHeight(el);
    const width = el.clientWidth;
    const path = window.location.pathname;
    const state = states.get(el);
    if (!state) {
      states.set(el, { height, width, path, animation: null });
      return;
    }
    const next = { height, width, path };
    // The box resizing under its own animation, or noise: keep going.
    if (
      path === state.path &&
      Math.abs(width - state.width) < MIN_DELTA &&
      Math.abs(height - state.height) < MIN_DELTA
    ) {
      return;
    }
    if (
      !shouldAnimate(state, next) ||
      prefersReducedMotion() ||
      !el.animate ||
      // A region inside is easing: follow it, or two eases would stack.
      el.querySelector('[data-growing]') ||
      // Holding an inner region now would resize the observed page around it,
      // which the browser reports as a loop. `scan` eases it before layout.
      (!beforeLayout && !state.animation && regionAround(el))
    ) {
      state.animation?.cancel();
      Object.assign(state, next, { animation: null });
      delete el.dataset.growing;
      return;
    }
    // Start from wherever the box is now, mid-flight or settled.
    const from = state.animation
      ? el.getBoundingClientRect().height
      : state.height;
    state.animation?.cancel();
    Object.assign(state, next);
    const animation = el.animate(
      [
        { height: `${from}px`, overflow: 'clip' },
        { height: `${height}px`, overflow: 'clip' },
      ],
      growTiming(getComputedStyle(el)),
    );
    state.animation = animation;
    el.dataset.growing = '';
    animation.onfinish = animation.oncancel = () => {
      if (state.animation !== animation) return;
      state.animation = null;
      // The regions around take the final height while they still follow.
      for (let outer = regionAround(el); outer; outer = regionAround(outer))
        sync(outer);
      delete el.dataset.growing;
    };
  };

  const observed = new Set<Element>();
  const resize = new ResizeObserver((entries) => {
    const regions = new Set<HTMLElement>();
    for (const entry of entries) {
      const region = regionAround(entry.target);
      if (region) regions.add(region);
    }
    regions.forEach((region) => sync(region));
  });

  const observeChildren = (el: HTMLElement) => {
    for (const child of Array.from(el.children)) {
      if (observed.has(child)) continue;
      observed.add(child);
      resize.observe(child);
    }
  };

  const scan = () => {
    // Inner regions first, so the ones around them know to follow.
    for (const el of Array.from(
      root.querySelectorAll<HTMLElement>(GROW_SELECTOR),
    ).reverse()) {
      if (regionAround(el)) sync(el, true);
      // Only the children are observed: they carry every height and width
      // change, and `sync` resizes the box itself, which would make the
      // browser report "ResizeObserver loop" errors if the box were observed.
      observeChildren(el);
      // A removed child reports no region, so ask for one report per scan.
      // Observing again delivers it after layout, in the same frame; measuring
      // here would force a layout of the page while it is still changing.
      const child = el.firstElementChild;
      if (child) {
        resize.unobserve(child);
        resize.observe(child);
      } else {
        sync(el);
      }
    }
    for (const child of observed) {
      if (!child.parentElement?.matches(GROW_SELECTOR)) {
        observed.delete(child);
        resize.unobserve(child);
      }
    }
  };

  let frame = 0;
  const mutations = new MutationObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      scan();
    });
  });
  mutations.observe(root, { childList: true, subtree: true });
  scan();

  return () => {
    cancelAnimationFrame(frame);
    mutations.disconnect();
    resize.disconnect();
    observed.clear();
  };
}
