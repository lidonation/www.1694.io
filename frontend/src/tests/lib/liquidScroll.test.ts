import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { liquidScrollTo, startLiquidScroll } from '@/lib/liquidScroll';

const TARGET = 2000;
let scrollY = 0;
let progress = 0;
let frames: FrameRequestCallback[] = [];
let stop: () => void;
let target: HTMLElement;

/** Run the frame that is waiting, with the eased clock at `at`. */
const frame = (at: number) => {
  progress = at;
  const run = frames;
  frames = [];
  run.forEach((callback) => callback(0));
};

const link = (href: string) => {
  const a = document.createElement('a');
  a.href = href;
  document.body.append(a);
  return a;
};
/** Click, and say whether the link was taken over from the browser. */
const click = (a: HTMLElement, init: MouseEventInit = {}) => {
  // jsdom would otherwise try to navigate.
  const event = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  let taken = false;
  const last = (e: Event) => {
    taken = e.defaultPrevented;
    e.preventDefault();
  };
  window.addEventListener('click', last, { once: true });
  a.dispatchEvent(event);
  return taken;
};

beforeEach(() => {
  scrollY = 0;
  frames = [];
  window.history.replaceState(null, '', '/en/page?tab=a');
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
  vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => {
    scrollY = o.top!;
  }) as typeof window.scrollTo);
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(
    10_000,
  );
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) =>
    frames.push(run),
  );
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.stubGlobal(
    'KeyframeEffect',
    class {
      getComputedTiming = () => ({ progress });
    },
  );
  vi.stubGlobal(
    'Animation',
    class {
      constructor(public effect: KeyframeEffect) {}
      play() {}
      cancel() {}
      get playState() {
        return progress === 1 ? 'finished' : 'running';
      }
    },
  );
  target = document.createElement('section');
  target.id = 'steps';
  target.tabIndex = -1;
  target.style.scrollMarginTop = '96px';
  target.getBoundingClientRect = () =>
    ({ top: TARGET - scrollY, height: 100, bottom: 0 }) as DOMRect;
  // The browser's own jump, for a hash that is already current.
  target.scrollIntoView = () => {
    scrollY = TARGET - 96;
  };
  document.body.append(target);
  stop = startLiquidScroll();
});
afterEach(() => {
  stop();
  document.body.replaceChildren();
  delete document.documentElement.dataset.motion;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a link to this page eases to its target, clear of the scroll margin', () => {
  window.history.replaceState(null, '', '#steps');
  expect(click(link('#steps'))).toBe(true);
  expect(scrollY).toBe(0);
  expect(target).toHaveFocus();
  frame(0.5);
  expect(scrollY).toBe((TARGET - 96) / 2);
  frame(1);
  expect(scrollY).toBe(TARGET - 96);
  expect(frames).toEqual([]);
});

test('the address keeps the hash', () => {
  click(link('#steps'));
  expect(window.location.hash).toBe('#steps');
});

test('the reader taking over stops it', () => {
  liquidScrollTo(target);
  frame(0.25);
  const reached = scrollY;
  window.dispatchEvent(new Event('wheel'));
  frame(1);
  expect(scrollY).toBe(reached);
});

test('other links, modified clicks and handled clicks are left alone', () => {
  expect(click(link('/en/other#steps'))).toBe(false);
  expect(click(link('/en/page?tab=b#steps'))).toBe(false);
  expect(click(link('#missing'))).toBe(false);
  expect(click(link('#steps'), { ctrlKey: true })).toBe(false);
  const own = link('#steps');
  own.addEventListener('click', (event) => event.preventDefault());
  click(own);
  expect(frames).toEqual([]);
  expect(scrollY).toBe(0);
});

test('with reduced motion the browser jumps', () => {
  document.documentElement.dataset.motion = 'reduce';
  expect(click(link('#steps'))).toBe(false);
  liquidScrollTo(target);
  expect(scrollY).toBe(TARGET - 96);
  expect(frames).toEqual([]);
});
