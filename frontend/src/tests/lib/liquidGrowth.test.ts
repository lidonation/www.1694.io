// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { shouldAnimate, startLiquidGrowth } from '@/lib/liquidGrowth';

const base = { height: 400, width: 800, path: '/en' };

test('growth on the same page flows', () => {
  expect(shouldAnimate(base, { ...base, height: 900 })).toBe(true);
});

test('shrinks land instantly so the footer never trails', () => {
  expect(shouldAnimate(base, { ...base, height: 120 })).toBe(false);
});

test('sub-pixel noise does not animate', () => {
  expect(shouldAnimate(base, { ...base, height: 400.4 })).toBe(false);
});

test('route changes and resizes land instantly', () => {
  expect(shouldAnimate(base, { ...base, height: 900, path: '/en/dreps' })).toBe(
    false,
  );
  expect(shouldAnimate(base, { ...base, height: 900, width: 390 })).toBe(false);
});

test('growth is watched through the children, never the box it resizes', () => {
  const observed: Element[] = [];
  let notify = (_: { target: Element }[]) => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe = (el: Element) => observed.push(el);
      unobserve = () => {};
      disconnect = () => {};
    },
  );
  document.body.innerHTML = '<div data-grow><section></section></div>';
  const [box, content] = [
    document.querySelector<HTMLElement>('[data-grow]')!,
    document.querySelector('section')!,
  ];
  let bottom = 100;
  content.getBoundingClientRect = () => ({ bottom }) as DOMRect;
  box.getBoundingClientRect = () => ({ top: 0, height: 100 }) as DOMRect;
  box.animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);

  const measure = vi.spyOn(content, 'getBoundingClientRect');
  const stop = startLiquidGrowth();
  // The first measurement waits for the observer, which reports after layout.
  expect(measure).not.toHaveBeenCalled();
  notify([{ target: content }]);
  bottom = 900;
  notify([{ target: content }]);

  expect(new Set(observed)).toEqual(new Set([content]));
  expect(box.animate).toHaveBeenCalledWith(
    [
      { height: '100px', overflow: 'clip' },
      { height: '900px', overflow: 'clip' },
    ],
    expect.anything(),
  );
  stop();
  vi.unstubAllGlobals();
});

test('growth after a child is removed starts from the shrunk height', async () => {
  let notify = (_: { target: Element }[]) => {};
  const unobserved: Element[] = [];
  const observed: Element[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe = (el: Element) => observed.push(el);
      unobserve = (el: Element) => unobserved.push(el);
      disconnect = () => {};
    },
  );
  document.body.innerHTML =
    '<div data-grow><section></section><section></section></div>';
  const box = document.querySelector<HTMLElement>('[data-grow]')!;
  const [kept, removed] = Array.from(box.children) as HTMLElement[];
  let bottom = 100;
  kept.getBoundingClientRect = () => ({ bottom }) as DOMRect;
  removed.getBoundingClientRect = () => ({ bottom: 900 }) as DOMRect;
  box.getBoundingClientRect = () => ({ top: 0, height: 100 }) as DOMRect;
  box.animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);

  const stop = startLiquidGrowth();
  notify([{ target: kept }, { target: removed }]);
  observed.length = 0;
  removed.remove();
  await new Promise((done) => requestAnimationFrame(done));
  // The removed child has no region left to report, so the kept one is asked
  // to; the shrink lands instantly.
  expect(observed).toEqual([kept]);
  notify([{ target: kept }]);
  bottom = 300;
  notify([{ target: kept }]);

  expect(box.animate).toHaveBeenCalledWith(
    [
      { height: '100px', overflow: 'clip' },
      { height: '300px', overflow: 'clip' },
    ],
    expect.anything(),
  );
  expect(unobserved).toContain(removed);
  stop();
  vi.unstubAllGlobals();
});

test('a page follows a region that grows inside it and never eases against it', async () => {
  let notify = (_: { target: Element }[]) => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe = () => {};
      unobserve = () => {};
      disconnect = () => {};
    },
  );
  document.body.innerHTML =
    '<div data-grow><section><div data-grow><p></p></div></section></div>';
  const [page, region] = Array.from(
    document.querySelectorAll<HTMLElement>('[data-grow]'),
  );
  const [section, text] = [
    document.querySelector('section')!,
    document.querySelector('p')!,
  ];
  const bottoms = { section: 500, text: 100 };
  section.getBoundingClientRect = () =>
    ({ bottom: bottoms.section }) as DOMRect;
  text.getBoundingClientRect = () => ({ bottom: bottoms.text }) as DOMRect;
  const running = { cancel: vi.fn() } as unknown as Animation;
  for (const el of [page, region]) {
    el.getBoundingClientRect = () => ({ top: 0, height: 100 }) as DOMRect;
    el.animate = vi.fn(() => running);
  }
  const both = [{ target: section }, { target: text }];
  const stop = startLiquidGrowth();
  notify(both);

  // The region is held before layout, so the observer never sees it resize the
  // page from inside its own callback.
  bottoms.text = 900;
  text.append('More');
  await new Promise((done) => requestAnimationFrame(done));
  expect(region.animate).toHaveBeenCalledOnce();
  notify(both);
  expect(region.animate).toHaveBeenCalledOnce();
  bottoms.section = 700;
  notify([{ target: section }]);
  // The last frame of the region's animation can land with its end.
  bottoms.section = 1300;
  running.onfinish?.({} as AnimationPlaybackEvent);
  notify([{ target: section }]);
  expect(page.animate).not.toHaveBeenCalled();
  expect(region.dataset.growing).toBeUndefined();

  // Growth without a change to the page's elements, such as an image that
  // loads, lands in the region and eases on the page.
  Object.assign(bottoms, { section: 1800, text: 1400 });
  notify(both);
  expect(region.animate).toHaveBeenCalledOnce();
  expect(page.animate).toHaveBeenCalledWith(
    [
      { height: '1300px', overflow: 'clip' },
      { height: '1800px', overflow: 'clip' },
    ],
    expect.anything(),
  );
  // A shrink in mid-flight ends the animation and its mark.
  expect(page.dataset.growing).toBe('');
  bottoms.section = 400;
  notify([{ target: section }]);
  expect(page.dataset.growing).toBeUndefined();
  stop();
  vi.unstubAllGlobals();
});
