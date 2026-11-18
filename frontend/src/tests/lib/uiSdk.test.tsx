import { expect, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';

test('ui-sdk components load in Jest and handle a switch toggle', () => {
  render(
    <label data-slot="label">
      Show retired DReps
      <Switch>
        <SwitchThumb />
      </Switch>
    </label>,
  );
  const control = screen.getByRole('switch', { name: 'Show retired DReps' });
  expect(control.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(control);
  expect(control.getAttribute('aria-checked')).toBe('true');
});
