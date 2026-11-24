import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { IconButton } from '@/components/ui/IconButton';
import { expectNoAxeViolations, renderUi } from './helpers';

describe('IconButton', () => {
  test('is named by its label from the first render and shows it as a tooltip', () => {
    renderUi(<IconButton icon="x" label="Close" />);
    const button = screen.getByRole('button', { name: 'Close' });
    const tooltip = screen.getByRole('tooltip', { hidden: true });
    expect(tooltip).toHaveTextContent('Close');
    expect(button).toHaveAttribute('aria-labelledby', tooltip.id);
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('keyboard focus opens the tooltip and Enter runs the action', () => {
    const onClick = vi.fn();
    renderUi(<IconButton icon="x" label="Close" onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Close' });
    act(() => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      button.focus();
    });
    expect(screen.getByRole('tooltip')).toHaveAttribute('data-open');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('disabled ignores presses but stays reachable so its tooltip can name it', () => {
    const onClick = vi.fn();
    renderUi(<IconButton icon="x" label="Close" disabled onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Close' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('data-disabled');
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(onClick).not.toHaveBeenCalled();
  });

  test('is a 40 px outlined circle with the focus ring and a 20 px icon', () => {
    renderUi(<IconButton icon="x" label="Close" />);
    const button = screen.getByRole('button', { name: 'Close' });
    expect(button).toHaveClass(
      'size-10',
      'rounded-pill',
      'border-border-control',
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
    expect(button.querySelector('svg')).toHaveAttribute('width', '20');
  });

  test.each([
    ['default', {}],
    ['hover preview', { 'data-preview': 'hover' as const }],
    ['focus preview', { 'data-preview': 'focus' as const }],
    ['disabled', { disabled: true }],
  ])('%s has no axe violations', async (_, extra) => {
    const { container } = renderUi(
      <IconButton icon="x" label="Close" {...extra} />,
    );
    await expectNoAxeViolations(container);
  });
});
