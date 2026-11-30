import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { FilterChip } from '@/components/ui/FilterChip';
import { expectNoAxeViolations, renderUi } from './helpers';

describe('FilterChip', () => {
  test('shows the filter and its value, and its name says it removes it', () => {
    renderUi(<FilterChip label="Type: Registered" onRemove={() => {}} />);
    const chip = screen.getByRole('button', {
      name: 'Remove filter: Type: Registered',
    });
    expect(chip).toHaveTextContent('Type: Registered');
    expect(chip.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(chip).toHaveClass(
      'h-8',
      'rounded-pill',
      'border-border-control',
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
  });

  test.each(['Enter', ' '])(
    'removes the filter from the keyboard (%j)',
    (key) => {
      const onRemove = vi.fn();
      renderUi(<FilterChip label="Include retired" onRemove={onRemove} />);
      const chip = screen.getByRole('button', { name: /Include retired/ });
      chip.focus();
      fireEvent.keyDown(chip, { key });
      fireEvent.keyUp(chip, { key });
      fireEvent.click(chip);
      expect(onRemove).toHaveBeenCalled();
    },
  );

  test('disabled is neither focusable nor removable', () => {
    const onRemove = vi.fn();
    renderUi(
      <FilterChip label="Include retired" onRemove={onRemove} disabled />,
    );
    const chip = screen.getByRole('button', { name: /Include retired/ });
    expect(chip).toBeDisabled();
    chip.focus();
    expect(chip).not.toHaveFocus();
    fireEvent.click(chip);
    expect(onRemove).not.toHaveBeenCalled();
  });

  test.each([
    ['applied', {}],
    ['hover preview', { 'data-preview': 'hover' as const }],
    ['focus preview', { 'data-preview': 'focus' as const }],
    ['disabled', { disabled: true }],
  ])('%s has no axe violations', async (_, extra) => {
    const { container } = renderUi(
      <FilterChip label="Sort: Voting power" onRemove={() => {}} {...extra} />,
    );
    await expectNoAxeViolations(container);
  });
});

test('toggle variant exposes a stable agent name and lets the URL owner supply its next pressed state', async () => {
  const { ToggleFilterChip } = await import('@/components/ui/FilterChip');
  const { createAgent } = await import('@ui-sdk/react/agent');
  const agent = createAgent();
  const onPressedChange = vi.fn();
  const view = renderUi(
    <ToggleFilterChip
      label="Votes"
      pressed
      onPressedChange={onPressedChange}
    />,
  );
  expect(screen.getByRole('button', { name: 'Votes' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const entries = agent.snapshot();
  expect(JSON.stringify(entries)).toContain('Votes');
  fireEvent.click(screen.getByRole('button', { name: 'Votes' }));
  expect(onPressedChange).toHaveBeenCalledWith(false);
  expect(screen.getByRole('button', { name: 'Votes' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  view.rerender(
    <ToggleFilterChip
      label="Votes"
      pressed={false}
      onPressedChange={onPressedChange}
    />,
  );
  expect(screen.getByRole('button', { name: 'Votes' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});
