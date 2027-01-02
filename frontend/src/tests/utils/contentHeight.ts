import { vi } from 'vitest';

/**
 * Gives every element one height and reports it as soon as it is observed,
 * because jsdom has no layout. Undo it with `vi.restoreAllMocks()` and
 * `vi.unstubAllGlobals()`.
 */
export function stubContentHeight(height: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(
    height,
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: () => void) {}
      observe = () => this.callback();
      unobserve = () => {};
      disconnect = () => {};
    },
  );
}
