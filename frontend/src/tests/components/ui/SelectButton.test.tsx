import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { SelectButton } from '@/components/ui/SelectButton';
import { expectNoAxeViolations, renderUi } from './helpers';

const options = [
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
  { value: 'ja', label: '日本語' },
];

describe('SelectButton', () => {
  test('is a combobox named by its hidden label that shows the current value', () => {
    renderUi(
      <SelectButton label="Language" options={options} defaultValue="en" />,
    );
    const trigger = screen.getByRole('combobox', { name: /Language/ });
    expect(trigger).toHaveTextContent('English');
    expect(trigger).toHaveClass(
      'min-h-10',
      'py-space-2',
      'text-start',
      'rounded-pill',
      'border-border-control',
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
    expect(screen.getByText('Language')).toHaveClass('sr-only');
  });

  test('the keyboard opens the list, marks the current value and chooses another', () => {
    const onValueChange = vi.fn();
    renderUi(
      <SelectButton
        label="Language"
        options={options}
        defaultValue="en"
        onValueChange={onValueChange}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: /Language/ });
    trigger.focus();
    act(() => {
      fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    });
    expect(screen.getByRole('listbox')).toBeVisible();
    expect(screen.getByRole('option', { name: 'English' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    act(() => {
      fireEvent.click(screen.getByRole('option', { name: 'Deutsch' }));
    });
    expect(onValueChange).toHaveBeenCalledWith('de');
    expect(trigger).toHaveTextContent('Deutsch');
  });

  test('disabled is neither focusable nor openable', () => {
    renderUi(
      <SelectButton
        label="Language"
        options={options}
        defaultValue="en"
        disabled
      />,
    );
    const trigger = screen.getByRole('combobox', { name: /Language/ });
    expect(trigger).toBeDisabled();
    trigger.focus();
    expect(trigger).not.toHaveFocus();
    fireEvent.click(trigger);
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  test.each([
    ['default', {}],
    ['hover preview', { 'data-preview': 'hover' as const }],
    ['focus preview', { 'data-preview': 'focus' as const }],
    ['disabled', { disabled: true }],
  ])('%s has no axe violations', async (_, extra) => {
    const { container } = renderUi(
      <SelectButton
        label="Language"
        options={options}
        defaultValue="en"
        {...extra}
      />,
    );
    await expectNoAxeViolations(container);
  });

  test('the open list has no axe violations', async () => {
    const { container } = renderUi(
      <SelectButton label="Language" options={options} defaultValue="en" />,
    );
    act(() => {
      fireEvent.click(screen.getByRole('combobox'));
    });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});

test('showLabel writes the label before the value and keeps the hidden name', () => {
  renderUi(
    <SelectButton label="Language" options={options} value="en" showLabel />,
  );
  const trigger = screen.getByRole('combobox', { name: 'Language' });
  expect(trigger).toHaveTextContent('Language: English');
});
