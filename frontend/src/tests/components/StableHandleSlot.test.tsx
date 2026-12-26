import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { StableHandleSlot } from '@/components/molecules/StableHandleSlot';
import { parseDisplayHandle } from '@/components/ui/ADAHandleChip';

test.each([
  ['full', {}],
  ['compact', { compact: true }],
  ['yielding', { yields: true }],
])('keeps one silent %s box for empty and found handles', (_, sizing) => {
  const view = render(<StableHandleSlot size="label" {...sizing} />);
  const slot = () => view.container.querySelector('[data-handle-slot]')!;
  const classes = slot().className;
  // Spec 16 rule 10: no visible placeholder while a lookup is pending.
  expect(slot()).toBeEmptyDOMElement();
  expect(slot()).toHaveAttribute('aria-hidden', 'true');
  view.rerender(
    <StableHandleSlot
      size="label"
      {...sizing}
      handle={parseDisplayHandle('ada@drep')}
    />,
  );
  expect(slot().className).toBe(classes);
  expect(view.getByText('ADA Handle $ada@drep')).toBeInTheDocument();
});

test('only a yielding box gives up width beside a fixed neighbour', () => {
  const { container } = render(
    <>
      <StableHandleSlot size="label" compact />
      <StableHandleSlot size="label" yields />
    </>,
  );
  const [compact, yielding] = container.querySelectorAll('[data-handle-slot]');
  expect(compact).toHaveClass('shrink-0');
  expect(yielding).toHaveClass('min-w-0', 'shrink', 'grow', 'basis-20');
  expect(yielding).not.toHaveClass('shrink-0');
});
