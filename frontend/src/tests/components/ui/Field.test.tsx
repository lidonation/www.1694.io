import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Field } from '@/components/ui/Field';
import { expectNoAxeViolations, renderUi } from './helpers';

describe('Field', () => {
  test('the label sits above the control and names it', () => {
    renderUi(<Field label="Display name" defaultValue="Ada Lovelace" />);
    const input = screen.getByRole('textbox', { name: 'Display name' });
    const label = screen.getByText('Display name');
    expect(
      label.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(label).toHaveAttribute('for', input.id);
  });

  test('the error is tied to the control, announced with it and drawn under it', () => {
    renderUi(
      <Field
        label="Payment address"
        defaultValue="addr1q9…"
        description="Starts with addr1"
        error="Enter a valid payment address"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Payment address' });
    const error = screen.getByText('Enter a valid payment address');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain(
      error.id,
    );
    expect(input).toHaveAccessibleDescription(
      expect.stringContaining('Enter a valid payment address'),
    );
    expect(
      input.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(input).toHaveClass(
      'aria-invalid:border-status-danger',
      'aria-invalid:ring-1',
      'aria-invalid:ring-status-danger',
    );
  });

  test('without an error the field is valid and shows no error', () => {
    renderUi(<Field label="Display name" description="Set by your wallet" />);
    const input = screen.getByRole('textbox', { name: 'Display name' });
    expect(input).not.toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Set by your wallet');
  });

  test('disabled is neither focusable nor editable', () => {
    const onValueChange = vi.fn();
    renderUi(
      <Field
        label="DRep ID"
        defaultValue="drep1y2x7w0qk…k9qf4"
        disabled
        onValueChange={onValueChange}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'DRep ID' });
    expect(input).toBeDisabled();
    input.focus();
    expect(input).not.toHaveFocus();
  });

  test('typing reports the value', () => {
    const onValueChange = vi.fn();
    renderUi(<Field label="Title" onValueChange={onValueChange} />);
    fireEvent.input(screen.getByRole('textbox', { name: 'Title' }), {
      target: { value: 'Why I vote yes' },
    });
    expect(onValueChange).toHaveBeenCalledWith(
      'Why I vote yes',
      expect.anything(),
    );
  });

  test('draws the 40 px input with the focus ring', () => {
    renderUi(<Field label="Title" placeholder="What is this note about?" />);
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveClass(
      'h-10',
      'rounded-medium',
      'px-space-3',
      'border-border-control',
      'placeholder:text-text-secondary',
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
  });

  test.each([
    ['default', { defaultValue: 'Ada Lovelace' }],
    ['placeholder', { placeholder: 'What is this note about?' }],
    ['focus preview', { 'data-preview': 'focus' as const }],
    ['error', { error: 'Enter a valid payment address' }],
    ['disabled', { disabled: true, description: 'Set by your wallet' }],
  ])('%s has no axe violations', async (_, extra) => {
    const { container } = renderUi(<Field label="Display name" {...extra} />);
    await expectNoAxeViolations(container);
  });
});
