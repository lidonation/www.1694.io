import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Checkbox } from '@/components/ui/Checkbox';
import { expectNoAxeViolations, renderUi } from './helpers';

test('is a checkbox named by its visible label that reports each change', () => {
  const onCheckedChange = vi.fn();
  renderUi(
    <Checkbox
      label="Include retired DReps"
      checked={false}
      onCheckedChange={onCheckedChange}
    />,
  );
  const box = screen.getByRole('checkbox', { name: 'Include retired DReps' });
  expect(box).not.toBeChecked();
  fireEvent.click(screen.getByText('Include retired DReps'));
  expect(onCheckedChange).toHaveBeenLastCalledWith(true);
});

test('shows its checked state and unchecks', () => {
  const onCheckedChange = vi.fn();
  renderUi(
    <Checkbox
      label="Include retired DReps"
      checked
      onCheckedChange={onCheckedChange}
    />,
  );
  const box = screen.getByRole('checkbox', { name: 'Include retired DReps' });
  expect(box).toBeChecked();
  fireEvent.click(box);
  expect(onCheckedChange).toHaveBeenLastCalledWith(false);
});

test.each([false, true])(
  'checked %s has no axe violations',
  async (checked) => {
    const { container } = renderUi(
      <Checkbox label="Include retired DReps" checked={checked} />,
    );
    await expectNoAxeViolations(container);
  },
);
