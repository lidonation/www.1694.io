import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { Button } from '@/components/ui/Button';
import messages from '../../../../messages/en.json';
import { expectNoAxeViolations, renderUi } from './helpers';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/en',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

describe('Button', () => {
  test.each(['Enter', ' '])('runs its action from the keyboard (%j)', (key) => {
    const onClick = vi.fn();
    renderUi(<Button onClick={onClick}>Delegate</Button>);
    const button = screen.getByRole('button', { name: 'Delegate' });
    button.focus();
    fireEvent.keyDown(button, { key });
    fireEvent.keyUp(button, { key });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalled();
    expect(button).toHaveAttribute('type', 'button');
  });

  test('disabled is neither focusable nor clickable', () => {
    const onClick = vi.fn();
    renderUi(
      <Button variant="secondary" disabled onClick={onClick}>
        Claim profile
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Claim profile' });
    expect(button).toBeDisabled();
    button.focus();
    expect(button).not.toHaveFocus();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('pending keeps focus and its width, sets aria-busy and ignores presses', () => {
    const onClick = vi.fn();
    renderUi(
      <Button pending pendingLabel="Waiting for wallet…" onClick={onClick}>
        Continue in wallet
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Waiting for wallet…' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    // Both labels share one grid cell, so the wider one sets the width.
    const idle = within(button).getByText('Continue in wallet');
    expect(idle).toHaveClass('invisible', 'col-start-1', 'row-start-1');
    expect(
      within(button).getByText('Waiting for wallet…').parentElement,
    ).toHaveClass('col-start-1', 'row-start-1');
  });

  test('going pending is announced politely; idle says nothing', () => {
    const { rerender } = renderUi(
      <Button pending={false} pendingLabel="Waiting for wallet…">
        Continue in wallet
      </Button>,
    );
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <Button pending pendingLabel="Waiting for wallet…">
          Continue in wallet
        </Button>
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for wallet…');
    expect(screen.getByRole('status')).toHaveClass('sr-only');
  });

  test('an async action shows the pending label until it settles', async () => {
    let finish!: () => void;
    const action = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    renderUi(
      <Button onClick={action} pendingLabel="Saving changes">
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAccessibleName('Saving changes');
    expect(within(button).getByText('Save')).toHaveClass('invisible');
    fireEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
    });
    expect(button).not.toHaveAttribute('aria-busy');
    expect(button).toHaveAccessibleName('Save');
  });

  test('controlled pending honors the custom announcement', () => {
    renderUi(
      <Button pending pendingAnnouncement="Waiting for signature">
        Delegate
      </Button>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Waiting for signature',
    );
  });

  test('a button that never goes pending adds no status region', () => {
    renderUi(<Button>Delegate</Button>);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('a pending button without its own label keeps its text', () => {
    renderUi(<Button pending>Delegate</Button>);
    expect(screen.getByRole('button', { name: 'Delegate' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  test('draws the three kinds from the role utilities', () => {
    renderUi(
      <>
        <Button>Search</Button>
        <Button variant="secondary">Claim profile</Button>
        <Button variant="text">Cancel</Button>
      </>,
    );
    const [primary, secondary, text] = screen.getAllByRole('button');
    for (const button of [primary, secondary, text]) {
      expect(button).toHaveClass('min-h-10', 'rounded-pill', 'type-label');
      expect(button).toHaveClass(
        'ui-focus:outline-2',
        'ui-focus:outline-offset-2',
        'ui-focus:outline-focus-ring',
      );
    }
    expect(primary).toHaveClass('bg-action-primary', 'text-action-on-primary');
    expect(secondary).toHaveClass('border-border-control', 'bg-surface-raised');
    expect(text).toHaveClass('bg-transparent');
    expect(text).not.toHaveClass('border');
  });

  test('a link to another site says so, opens a new tab and carries ↗', () => {
    renderUi(
      <Button variant="secondary" href="https://gov.tools" external>
        View on GovTool
      </Button>,
    );
    const link = screen.getByRole('link', {
      name: /^View on GovTool ?\(opens in a new tab\)$/,
    });
    expect(link).toHaveAttribute('href', 'https://gov.tools');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('an internal link keeps the locale prefix', () => {
    renderUi(<Button href="/dreps/list">Browse all DReps</Button>);
    expect(
      screen.getByRole('link', { name: 'Browse all DReps' }),
    ).toHaveAttribute('href', '/en/dreps/list');
  });

  test.each([
    ['primary default', <Button key="a">Delegate</Button>],
    [
      'primary pending',
      <Button key="b" pending pendingLabel="Waiting for wallet…">
        Delegate
      </Button>,
    ],
    [
      'primary disabled',
      <Button key="c" disabled>
        Delegate
      </Button>,
    ],
    [
      'secondary focus preview',
      <Button key="d" variant="secondary" data-preview="focus">
        Claim profile
      </Button>,
    ],
    [
      'text hover preview',
      <Button key="e" variant="text" data-preview="hover">
        Cancel
      </Button>,
    ],
    [
      'external link',
      <Button key="f" variant="secondary" href="https://gov.tools" external>
        View on GovTool
      </Button>,
    ],
  ])('%s has no axe violations', async (_, ui) => {
    const { container } = renderUi(ui);
    await expectNoAxeViolations(container);
  });
});
