import { render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { RouteCloud } from '@/components/layout/RouteCloud';

let path = '/en';
vi.mock('next/navigation', () => ({ usePathname: () => path }));

const cancel = vi.fn();
const animate = vi.fn(() => ({ cancel }));
const prototype = HTMLDivElement.prototype;
const original = Object.getOwnPropertyDescriptor(prototype, 'animate');
function mount(matches = true) {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([]);
  Object.defineProperty(prototype, 'animate', {
    configurable: true,
    value: animate,
  });
  const view = render(<RouteCloud />);
  const visit = (url: string) => {
    path = url;
    view.rerender(<RouteCloud />);
    vi.advanceTimersByTime(20);
  };
  return visit;
}
afterEach(() => {
  if (original) Object.defineProperty(prototype, 'animate', original);
  else Reflect.deleteProperty(prototype, 'animate');
  path = '/en';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

test('first arrival and interruptible cross-section navigation only', () => {
  const visit = mount();
  vi.advanceTimersByTime(20);
  expect(animate).toHaveBeenLastCalledWith(
    expect.any(Array),
    expect.objectContaining({ duration: 480 }),
  );
  visit('/en/dreps/list');
  expect(cancel).toHaveBeenCalledOnce();
  expect(animate).toHaveBeenLastCalledWith(
    expect.any(Array),
    expect.objectContaining({ duration: 240 }),
  );
  visit('/en/dreps');
  visit('/en/voting-center');
  visit('/en/dreps/workflow/profile/new');
  history.replaceState(null, '', '/en/analytics');
  window.dispatchEvent(new PopStateEvent('popstate'));
  visit('/en/analytics');
  expect(animate).toHaveBeenCalledTimes(2);
});

test('restoring before the first frame stays static without delaying the next section', () => {
  const visit = mount();
  window.dispatchEvent(
    new PageTransitionEvent('pagehide', { persisted: true }),
  );
  window.dispatchEvent(
    new PageTransitionEvent('pageshow', { persisted: true }),
  );
  vi.advanceTimersByTime(20);
  expect(animate).not.toHaveBeenCalled();
  visit('/en/analytics');
  expect(animate).toHaveBeenLastCalledWith(
    expect.any(Array),
    expect.objectContaining({ duration: 240 }),
  );
});

test('reduced motion stays static', () => {
  mount(false)('/en/analytics');
  expect(animate).not.toHaveBeenCalled();
});
