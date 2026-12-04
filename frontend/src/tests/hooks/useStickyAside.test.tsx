import { afterEach, expect, test } from 'vitest';
import { render } from '@testing-library/react';
import { useStickyAside } from '@/hooks/useStickyAside';

function Aside({ inset }: { inset?: number }) {
  const ref = useStickyAside(true, inset);
  return <aside ref={ref} data-testid="aside" />;
}
const rect = HTMLElement.prototype.getBoundingClientRect;
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = rect;
  Object.defineProperty(window, 'innerHeight', {
    value: 768,
    configurable: true,
  });
});
test('holds the aside below a top inset and lets a tall aside reach its bottom', () => {
  Object.defineProperty(window, 'innerHeight', {
    value: 600,
    configurable: true,
  });
  HTMLElement.prototype.getBoundingClientRect = function () {
    return { height: 400 } as DOMRect;
  };
  const short = render(<Aside inset={56} />);
  expect(
    short.getByTestId('aside').style.getPropertyValue('--sticky-aside-top'),
  ).toBe('80px');
  short.unmount();
  HTMLElement.prototype.getBoundingClientRect = function () {
    return { height: 1000 } as DOMRect;
  };
  const tall = render(<Aside inset={56} />);
  window.scrollY = 2000;
  window.dispatchEvent(new Event('resize'));
  // Its bottom stays reachable: 600 - 1000 - 24.
  expect(
    tall.getByTestId('aside').style.getPropertyValue('--sticky-aside-top'),
  ).toBe('-424px');
});
