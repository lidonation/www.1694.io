import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useGlideOnReflow } from '@/hooks/useGlideOnReflow';

const tops: Record<string, number> = {};
const animate = vi.fn();
const observed: Element[] = [];
let reflow = () => {};

beforeEach(() => {
  animate.mockReset();
  observed.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        reflow = callback;
      }
      observe = (el: Element) => observed.push(el);
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(
    function (this: HTMLElement) {
      return tops[this.dataset.glide!] ?? 0;
    },
  );
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations');
  delete document.documentElement.dataset.motion;
});

function List() {
  const ref = useGlideOnReflow<HTMLDivElement>();
  return (
    <div ref={ref}>
      <div data-glide="first" />
      <div data-glide="second" />
    </div>
  );
}

test('a group moved by the one above starts from where it was seen', () => {
  Object.assign(tops, { first: 0, second: 200 });
  render(<List />);
  reflow();
  expect(animate).not.toHaveBeenCalled();

  tops.second = 120;
  reflow();
  expect(animate).toHaveBeenCalledTimes(1);
  expect(animate.mock.calls[0][0]).toEqual([
    { transform: 'translateY(80px)' },
    { transform: 'none' },
  ]);
});

test('every group is watched once, for changes that cancel out', () => {
  const { container } = render(<List />);
  reflow();
  reflow();
  expect(observed).toEqual([
    container.firstChild,
    ...container.querySelectorAll('[data-glide]'),
  ]);
});

test('a group the browser already held in place does not glide', () => {
  Object.assign(tops, { first: 0, second: 200 });
  const { container } = render(<List />);
  container.scrollTop = 150;
  fireEvent.scroll(container);
  reflow();
  animate.mockReset();

  // Scroll anchoring: 80px left above the reader, and the scroll moved with it.
  // Its scroll event can come first, when something measured the new layout.
  tops.second = 120;
  Object.defineProperty(container, 'scrollHeight', { value: 920 });
  container.scrollTop = 70;
  fireEvent.scroll(container);
  reflow();
  expect(animate.mock.calls.map(([frames]) => frames[0].transform)).toEqual([
    'translateY(-80px)',
  ]);
  expect(animate.mock.contexts).toEqual([
    container.querySelector('[data-glide=first]'),
  ]);
});

test('Reduce motion places groups at once', () => {
  document.documentElement.dataset.motion = 'reduce';
  Object.assign(tops, { first: 0, second: 200 });
  render(<List />);
  reflow();
  tops.second = 120;
  reflow();
  expect(animate).not.toHaveBeenCalled();
});
