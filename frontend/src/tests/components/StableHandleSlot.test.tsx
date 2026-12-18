import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { StableHandleSlot } from '@/components/molecules/StableHandleSlot';
import { parseDisplayHandle } from '@/components/ui/ADAHandleChip';

test('keeps one silent box for empty and found handles', () => {
  const view = render(<StableHandleSlot size="label" />);
  const slot = () => view.container.querySelector('[data-handle-slot]')!;
  const classes = slot().className;
  // Spec 16 rule 10: no visible placeholder while a lookup is pending.
  expect(slot()).toBeEmptyDOMElement();
  expect(slot()).toHaveAttribute('aria-hidden', 'true');
  view.rerender(
    <StableHandleSlot size="label" handle={parseDisplayHandle('ada@drep')} />,
  );
  expect(slot().className).toBe(classes);
  expect(view.getByText('ADA Handle $ada@drep')).toBeInTheDocument();
});
