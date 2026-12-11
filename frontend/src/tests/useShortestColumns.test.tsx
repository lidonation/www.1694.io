import { act, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useShortestColumns } from '@/hooks/useShortestColumns';

function Cards() {
  const ref = useShortestColumns();
  return (
    <div ref={ref} data-testid="cards">
      {[300, 100, 150].map((height) => (
        <section key={height} data-height={height}>
          Card {height}
        </section>
      ))}
    </div>
  );
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
test('measures shortest-column positions without moving DOM nodes, resets at smaller widths and disconnects', () => {
  let matches = true;
  let changed = () => {};
  let next = 0;
  const queued = new Map<number, FrameRequestCallback>();
  const disconnect = vi.fn();
  const remove = vi.fn();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return matches;
    },
    addEventListener: (_event: string, callback: () => void) => {
      changed = callback;
    },
    removeEventListener: remove,
  }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    queued.set(++next, callback);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queued.delete(id));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      return { height: Number(this.dataset.height) || 0 } as DOMRect;
    },
  );
  const flush = () =>
    act(() => {
      const callbacks = [...queued.values()];
      queued.clear();
      callbacks.forEach((callback) => callback(0));
    });
  const view = render(<Cards />);
  flush();
  const parent = view.getByTestId('cards');
  const children = [...parent.children] as HTMLElement[];
  expect(children.map((child) => child.textContent)).toEqual([
    'Card 300',
    'Card 100',
    'Card 150',
  ]);
  expect(children.map((child) => child.style.gridColumn)).toEqual([
    '1',
    '2',
    '2',
  ]);
  expect(children[2].style.gridRow).toBe('125 / span 150');
  expect(parent).toHaveAttribute('data-measured');
  matches = false;
  act(() => changed());
  flush();
  expect(parent).not.toHaveAttribute('data-measured');
  expect(
    children.every((child) => !child.style.gridColumn && !child.style.gridRow),
  ).toBe(true);
  view.unmount();
  expect(disconnect).toHaveBeenCalled();
  expect(remove).toHaveBeenCalled();
  expect(queued.size).toBe(0);
});
test('without ResizeObserver the ordinary grid remains available', () => {
  vi.stubGlobal('ResizeObserver', undefined);
  const view = render(<Cards />);
  expect(view.getByTestId('cards')).not.toHaveAttribute('data-measured');
  expect(view.getAllByText(/Card/)).toHaveLength(3);
});
