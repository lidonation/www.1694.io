import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CappedContent } from '@/components/ui/CappedContent';
import { liquidScrollTo } from '@/lib/liquidScroll';
import { expectNoAxeViolations, renderUi } from './helpers';

vi.mock('@/lib/liquidScroll', () => ({ liquidScrollTo: vi.fn() }));

const REM = 16;
const CAP = 20;
const resized = new Set<() => void>();
let contentHeight = 0;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: () => void) {}
      observe = () => resized.add(this.callback);
      unobserve = () => {};
      disconnect = () => resized.delete(this.callback);
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
    () => contentHeight,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  resized.clear();
});

const resizeTo = (height: number) => {
  contentHeight = height;
  act(() => resized.forEach((notify) => notify()));
};

function Box() {
  const [open, setOpen] = useState(false);
  return (
    <CappedContent
      height={CAP}
      open={open}
      onOpenChange={setOpen}
      moreLabel="Read it all"
    >
      <a href="#first">First link</a>
      <a href="#last">Last link</a>
    </CappedContent>
  );
}
const view = (height: number) => {
  const result = renderUi(<Box />);
  resizeTo(height);
  return result;
};
const more = () => screen.queryByRole('button', { name: 'Read it all' });
const less = () => screen.queryByRole('button', { name: 'Show less' });
const fade = () => document.querySelector('[data-capped-fade]');
const capped = () => document.querySelector('[data-capped]');
const place = (el: Element, rect: Partial<DOMRect>) => {
  el.getBoundingClientRect = () => rect as DOMRect;
};

test.each([0.5 * CAP * REM, CAP * REM, (CAP + 5) * REM])(
  'content %i px high has no fade, no button and no cap',
  (height) => {
    view(height);
    expect(screen.queryByRole('button')).toBeNull();
    expect(fade()).toBeNull();
    expect(capped()).toBeNull();
  },
);

test('long content starts collapsed with all of it in the page, and the button opens and closes it', async () => {
  const { container } = view(2000);
  expect(more()).toHaveAttribute('aria-expanded', 'false');
  expect(more()).toHaveAttribute('aria-controls', capped()!.id);
  expect(fade()).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Last link' })).toBeInTheDocument();
  await expectNoAxeViolations(container);

  fireEvent.click(more()!);
  expect(less()).toHaveAttribute('aria-expanded', 'true');
  expect(fade()).toBeNull();
  expect(capped()).toBeNull();

  fireEvent.click(less()!);
  expect(more()).toHaveAttribute('aria-expanded', 'false');
  expect(capped()).not.toBeNull();
});

test('content that grows past the cap later gets the button, and loses it when it fits again', () => {
  view(100);
  resizeTo(2000);
  expect(more()).not.toBeNull();
  resizeTo(100);
  expect(more()).toBeNull();
});

test('closing returns to the top of the box only when it is off screen', () => {
  const { container } = view(2000);
  const root = container.firstElementChild!;
  fireEvent.click(more()!);
  place(root, { top: 40 });
  fireEvent.click(less()!);
  expect(liquidScrollTo).not.toHaveBeenCalled();

  fireEvent.click(more()!);
  place(root, { top: -900 });
  fireEvent.click(less()!);
  expect(liquidScrollTo).toHaveBeenCalledExactlyOnceWith(root);
});

test('keyboard focus in the cut part opens the box; focus in the part that shows does not', () => {
  view(2000);
  place(fade()!, { top: 200 });
  const first = screen.getByRole('link', { name: 'First link' });
  const last = screen.getByRole('link', { name: 'Last link' });
  place(first, { bottom: 20 });
  place(last, { bottom: 1900 });
  act(() => first.focus());
  expect(more()).not.toBeNull();
  act(() => last.focus());
  expect(less()).not.toBeNull();
  expect(last).toHaveFocus();
  expect(liquidScrollTo).toHaveBeenCalledExactlyOnceWith(last, {
    block: 'center',
  });
});

test('a browser that scrolls the cut part into view, as find in page does, opens the box', () => {
  view(2000);
  const box = capped()!;
  fireEvent.scroll(box);
  expect(more()).not.toBeNull();
  box.scrollTop = 700;
  fireEvent.scroll(box);
  expect(less()).not.toBeNull();
  expect(liquidScrollTo).toHaveBeenCalledOnce();
});
