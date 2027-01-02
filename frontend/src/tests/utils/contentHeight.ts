import { act } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * Gives every element one height and reports it as soon as it is observed,
 * because jsdom has no layout. Returns a function that changes the height and
 * reports it again. Undo it with `vi.restoreAllMocks()` and
 * `vi.unstubAllGlobals()`.
 */
export function stubContentHeight(height: number) {
  const observers = new Set<() => void>();
  const offsetHeight = vi
    .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    .mockReturnValue(height);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: () => void) {}
      observe = () => {
        observers.add(this.callback);
        this.callback();
      };
      unobserve = () => {};
      disconnect = () => observers.delete(this.callback);
    },
  );
  return (next: number) => {
    offsetHeight.mockReturnValue(next);
    act(() => observers.forEach((notify) => notify()));
  };
}
