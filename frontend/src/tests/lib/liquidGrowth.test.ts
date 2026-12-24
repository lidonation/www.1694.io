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
