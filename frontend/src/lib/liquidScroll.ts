/**
 * Liquid scroll: a link to a place on the same page eases there with the
 * site's `--motion-grow-*` tokens instead of jumping. One listener covers every
 * such link, so a new table of contents needs nothing of its own.
 */

import { growTiming, prefersReducedMotion } from './motion';

/** The longest journeys take this many times the token duration. */
const MAX_STRETCH = 2;
/** Any of these means that the reader has taken over. */
const TAKEOVER = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

type Block = 'start' | 'center';

const canGlide = () =>
  !prefersReducedMotion() && typeof KeyframeEffect === 'function';

const pixels = (value: string) => Number.parseFloat(value) || 0;

/** Read on every frame: content that loads on the way can move the target. */
function destination(target: Element, block: Block) {
  const page = document.documentElement;
  const rect = target.getBoundingClientRect();
  const clearance =
    block === 'center'
      ? (window.innerHeight - rect.height) / 2
      : pixels(getComputedStyle(target).scrollMarginTop) +
        pixels(getComputedStyle(page).scrollPaddingTop);
  const top = window.scrollY + rect.top - clearance;
  return Math.max(0, Math.min(top, page.scrollHeight - window.innerHeight));
}

let stop: (() => void) | undefined;

/** Ease from `from` to the target, which the browser has already jumped to. */
function glide(target: Element, from: number, block: Block) {
  const scroll = (top: number) => window.scrollTo({ top, behavior: 'instant' });
  const distance = Math.abs(window.scrollY - from);
  // Already there, or only a panel inside the page had to scroll.
  if (distance < 1) return;
  scroll(from);

  const { duration, easing } = growTiming(
    getComputedStyle(document.documentElement),
  );
  const stretch = Math.min(
    MAX_STRETCH,
    1 + distance / (window.innerHeight * 4),
  );
  // An effect without an element: the browser applies the easing token to time.
  const clock = new Animation(
    new KeyframeEffect(null, null, {
      duration: duration * stretch,
      easing,
      fill: 'both',
    }),
  );
  let frame = 0;
  const end = () => {
    cancelAnimationFrame(frame);
    clock.cancel();
    for (const type of TAKEOVER) window.removeEventListener(type, end, true);
    stop = undefined;
  };
  const step = () => {
    if (!target.isConnected) return end();
    const progress = clock.effect?.getComputedTiming().progress ?? 0;
    scroll(from + (destination(target, block) - from) * progress);
    if (clock.playState === 'finished') return end();
    frame = requestAnimationFrame(step);
  };
  for (const type of TAKEOVER)
    window.addEventListener(type, end, { capture: true, passive: true });
  stop = end;
  clock.play();
  frame = requestAnimationFrame(step);
}

/** Scroll to an element from a handler. A link to `#id` needs no handler. */
export function liquidScrollTo(
  target: HTMLElement,
  {
    block = 'start',
    focus = false,
    clearance,
  }: {
    block?: Block;
    focus?: boolean;
    /** Height (px) to leave above the target, below the page's scroll padding. */
    clearance?: number;
  } = {},
) {
  stop?.();
  if (clearance !== undefined) target.style.scrollMarginTop = `${clearance}px`;
  if (focus) target.focus({ preventScroll: true });
  if (block === 'center') {
    const { top, bottom, height } = target.getBoundingClientRect();
    if (height && top >= 0 && bottom <= window.innerHeight) return;
  }
  const from = window.scrollY;
  target.scrollIntoView({ block, behavior: 'instant' });
  if (canGlide()) glide(target, from, block);
}

/** The element a plain click on this link would scroll to on this page. */
function linkedTarget(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return null;
  const link =
    event.target instanceof Element &&
    event.target.closest<HTMLAnchorElement>('a[href]');
  if (!(link instanceof HTMLAnchorElement) || !link.hash) return null;
  if ((link.target && link.target !== '_self') || link.download) return null;
  const { origin, pathname, search } = window.location;
  if (
    `${link.origin}${link.pathname}${link.search}` !==
    origin + pathname + search
  )
    return null;
  let id = link.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // A malformed escape is matched as written, as the browser does.
  }
  const target = document.getElementById(id);
  return target && { target, hash: link.hash };
}

/** Ease every same-page link. With reduced motion the browser's jump stays. */
export function startLiquidScroll() {
  const onClick = (event: MouseEvent) => {
    if (!canGlide()) return;
    const linked = linkedTarget(event);
    if (!linked) return;
    event.preventDefault();
    stop?.();
    const { target, hash } = linked;
    const from = window.scrollY;
    // A real fragment navigation keeps history, `:target` and focus right.
    if (window.location.hash === hash) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    } else window.location.hash = hash;
    glide(target, from, 'start');
  };
  // On the window, so a component that handles its own link has had its say.
  window.addEventListener('click', onClick);
  return () => {
    window.removeEventListener('click', onClick);
    stop?.();
  };
}
