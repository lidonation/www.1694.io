import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useSmoothHeight } from '@/hooks/useSmoothHeight';

let size = { width: 400, height: 300 };
let resize = () => {};
let reduced = false;
const running = { playState: 'running', cancel: vi.fn() };
const animate = vi.fn((..._: unknown[]) => running);

function Box() {
  const { box, content } = useSmoothHeight<HTMLElement, HTMLDivElement>();
  return (
    <section ref={box}>
      <div ref={content} />
    </section>
  );
}

beforeEach(() => {
  size = { width: 400, height: 300 };
  reduced = false;
  running.playState = 'running';
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
    () => size.width,
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
    () => size.height,
  );
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    value: animate,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  animate.mockClear();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
});

const heights = () =>
  animate.mock.lastCall?.[0] as { height: string }[] | undefined;

test('glides from the old height to the new one', () => {
  render(<Box />);
  size.height = 120;
  resize();
  expect(heights()?.map(({ height }) => height)).toEqual(['300px', '120px']);
});

test('a change midway starts from the height on screen', () => {
  render(<Box />);
  size.height = 120;
  resize();
  size.height = 200;
  running.cancel.mockImplementationOnce(() => {
    size.height = 500;
  });
  resize();
  expect(heights()?.map(({ height }) => height)).toEqual(['200px', '500px']);
});

test('page resizes and reduced motion apply at once', () => {
  render(<Box />);
  size = { width: 300, height: 400 };
  resize();
  reduced = true;
  cleanup();
  render(<Box />);
  size.height = 100;
  resize();
  expect(animate).not.toHaveBeenCalled();
});
