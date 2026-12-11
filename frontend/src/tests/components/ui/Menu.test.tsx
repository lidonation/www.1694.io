import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Menu } from '@/components/ui/Menu';
import { expectNoAxeViolations, renderUi } from './helpers';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/en',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const sorts = [
  { value: 'power', label: 'Voting power' },
  { value: 'delegators', label: 'Delegators' },
  { value: 'name', label: 'Name' },
  { value: 'recent', label: 'Recently active' },
];

// Focus moves on the next frame, so let it settle after each key.
async function key(name: string) {
  act(() => {
    fireEvent.keyDown(document.activeElement as Element, { key: name });
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
}

async function openWithKeyboard(name: RegExp | string) {
  const trigger = screen.getByRole('button', { name });
  act(() => trigger.focus());
  await key('ArrowDown');
  return trigger;
}

describe('Menu', () => {
  test('opens from the keyboard under its trigger, aligned to the right edge', async () => {
    renderUi(
      <Menu
        trigger="Sort"
        items={sorts}
        selected="power"
        onSelect={() => {}}
      />,
    );
    const trigger = await openWithKeyboard('Sort');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu');
    expect(menu).toHaveAttribute('data-side', 'bottom');
    expect(menu).toHaveAttribute('data-align', 'end');
    expect(
      screen.getByRole('menuitemradio', { name: 'Voting power' }),
    ).toHaveFocus();
  });

  test('arrow keys, Home and End move through the rows, wrapping at the ends', async () => {
    renderUi(
      <Menu
        trigger="Sort"
        items={sorts}
        selected="power"
        onSelect={() => {}}
      />,
    );
    await openWithKeyboard('Sort');
    await key('ArrowDown');
    expect(
      screen.getByRole('menuitemradio', { name: 'Delegators' }),
    ).toHaveFocus();
    await key('End');
    expect(
      screen.getByRole('menuitemradio', { name: 'Recently active' }),
    ).toHaveFocus();
    await key('Home');
    expect(
      screen.getByRole('menuitemradio', { name: 'Voting power' }),
    ).toHaveFocus();
    await key('ArrowUp');
    expect(
      screen.getByRole('menuitemradio', { name: 'Recently active' }),
    ).toHaveFocus();
  });

  test('Escape closes it and returns focus to the trigger', async () => {
    renderUi(
      <Menu
        trigger="Sort"
        items={sorts}
        selected="power"
        onSelect={() => {}}
      />,
    );
    const trigger = await openWithKeyboard('Sort');
    await key('Escape');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  test('an outside click closes it', async () => {
    renderUi(
      <>
        <Menu
          trigger="Sort"
          items={sorts}
          selected="power"
          onSelect={() => {}}
        />
        <p>Outside</p>
      </>,
    );
    const trigger = await openWithKeyboard('Sort');
    act(() => {
      fireEvent.pointerDown(screen.getByText('Outside'));
      fireEvent.pointerUp(screen.getByText('Outside'));
      fireEvent.click(screen.getByText('Outside'));
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  test('the selected row carries the check; choosing another reports it and closes', async () => {
    const onSelect = vi.fn();
    renderUi(
      <Menu
        trigger="Sort"
        items={sorts}
        selected="power"
        onSelect={onSelect}
      />,
    );
    const trigger = await openWithKeyboard('Sort');
    const selected = screen.getByRole('menuitemradio', {
      name: 'Voting power',
    });
    expect(selected).toHaveAttribute('aria-checked', 'true');
    expect(selected.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(selected).toHaveClass('h-11');
    expect(selected).toHaveFocus();
    await key('ArrowDown');
    expect(
      screen.getByRole('menuitemradio', { name: 'Delegators' }),
    ).toHaveFocus();
    await key('Enter');
    expect(onSelect).toHaveBeenCalledWith('delegators');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  test('an action menu runs its items and can hold links', async () => {
    const onSelect = vi.fn();
    renderUi(
      <Menu
        trigger="Learn"
        onSelect={onSelect}
        items={[
          { value: 'cip', label: 'CIP-1694', href: '/learn/cip1694' },
          { value: 'dreps', label: 'About DReps', href: '/learn/dreps' },
          { value: 'copy', label: 'Copy link' },
        ]}
      />,
    );
    await openWithKeyboard('Learn');
    expect(screen.getByRole('menuitem', { name: 'CIP-1694' })).toHaveAttribute(
      'href',
      '/en/learn/cip1694',
    );
    act(() => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Copy link' }));
    });
    expect(onSelect).toHaveBeenCalledWith('copy');
  });

  test('a trigger without text is named', async () => {
    renderUi(
      <Menu
        trigger={<span aria-hidden="true">⋯</span>}
        triggerLabel="Wallet"
        items={sorts}
      />,
    );
    expect(screen.getByRole('button', { name: 'Wallet' })).toHaveClass(
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
  });

  test('the closed and the open menu have no axe violations', async () => {
    const { container } = renderUi(
      <Menu
        trigger="Sort"
        items={sorts}
        selected="power"
        onSelect={() => {}}
      />,
    );
    await expectNoAxeViolations(container);
    await openWithKeyboard('Sort');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
