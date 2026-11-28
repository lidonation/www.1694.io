import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { expectNoAxeViolations, renderUi } from './helpers';

const options = [
  { value: 'any', label: 'Any' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

test('is a named group of radios with the current value checked', () => {
  renderUi(<RadioGroup label="Status" options={options} value="active" />);
  const group = screen.getByRole('radiogroup', { name: 'Status' });
  expect(within(group).getAllByRole('radio')).toHaveLength(3);
  expect(within(group).getByRole('radio', { name: 'Active' })).toBeChecked();
  expect(within(group).getByRole('radio', { name: 'Any' })).not.toBeChecked();
});

test('choosing an option by its label reports the value', () => {
  const onValueChange = vi.fn();
  renderUi(
    <RadioGroup
      label="Status"
      options={options}
      value="any"
      onValueChange={onValueChange}
    />,
  );
  fireEvent.click(screen.getByText('Inactive'));
  expect(onValueChange).toHaveBeenLastCalledWith('inactive');
});

test('has no axe violations', async () => {
  const { container } = renderUi(
    <RadioGroup label="Status" options={options} value="any" />,
  );
  await expectNoAxeViolations(container);
});
