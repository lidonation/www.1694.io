import { render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { RouteCloud } from '@/components/layout/RouteCloud';

let path = '/en';
vi.mock('next/navigation', () => ({ usePathname: () => path }));

const cancel = vi.fn();
const animate = vi.fn(() => ({ cancel }));
function mount(matches = true) {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([]);
  const view = render(<RouteCloud />);
  const node = view.container.firstElementChild!;
  Object.defineProperty(node, 'animate', { value: animate });
  const visit = (url: string) => {
    path = url;
    view.rerender(<RouteCloud />);
    vi.advanceTimersByTime(20);
  };
  visit('/en/analytics');
  return visit;
}
afterEach(() => {
  path = '/en';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

test('first arrival and interruptible cross-section navigation only', () => {
  const visit = mount();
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

test('reduced motion stays static', () => {
  mount(false)('/en');
  expect(animate).not.toHaveBeenCalled();
});
