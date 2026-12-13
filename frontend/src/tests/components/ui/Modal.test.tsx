import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { expectNoAxeViolations, renderUi } from './helpers';

async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
}

function renderModal(onOpenChange = vi.fn()) {
  renderUi(
    <>
      <main>
        <h1>DRep profile</h1>
      </main>
      <Modal
        title="Delegate to Ada Lovelace?"
        trigger={<Button>Delegate</Button>}
        onOpenChange={onOpenChange}
        actions={
          <>
            <Button>Continue in wallet</Button>
            <Button variant="text">Cancel</Button>
          </>
        }
      >
        <p>
          Your voting power moves to this DRep. Your ada stays in your wallet.
        </p>
      </Modal>
    </>,
  );
  return onOpenChange;
}

async function open() {
  const trigger = screen.getByRole('button', { name: 'Delegate' });
  act(() => trigger.focus());
  act(() => {
    fireEvent.click(trigger);
  });
  await settle();
  return { trigger, dialog: screen.getByRole('dialog') };
}

function RationaleSteps() {
  const [title, setTitle] = useState('Write rationale');
  return (
    <Modal open size="rationale" focusTitle title={title}>
      <Button onClick={() => setTitle('Review rationale')}>Review</Button>
    </Modal>
  );
}

describe('Modal', () => {
  test('resets both possible scrollports before focusing a new rationale step', async () => {
    renderUi(<RationaleSteps />);
    await settle();
    const dialog = screen.getByRole('dialog');
    const body = dialog.children[1];
    // jsdom has no layout; exercise the state of both responsive scrollports.
    dialog.scrollTop = 320;
    body.scrollTop = 160;
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    await settle();
    expect(
      screen.getByRole('heading', { name: 'Review rationale' }),
    ).toHaveFocus();
    expect(body.scrollTop).toBe(0);
    expect(dialog.scrollTop).toBe(0);
  });

  test('is labelled by its only heading, an h2, and adds no h1', async () => {
    renderModal();
    const { dialog } = await open();
    const headings = within(dialog).getAllByRole('heading');
    expect(headings).toHaveLength(1);
    expect(headings[0].tagName).toBe('H2');
    expect(headings[0]).toHaveClass('type-title-sm');
    expect(dialog).toHaveAttribute('aria-labelledby', headings[0].id);
    expect(
      screen.getByRole('dialog', { name: 'Delegate to Ada Lovelace?' }),
    ).toBe(dialog);
    expect(dialog.querySelector('h1')).toBeNull();
  });

  test('focus moves inside and Tab keeps it there', async () => {
    renderModal();
    const { dialog } = await open();
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 6; i += 1) {
      act(() => {
        fireEvent.keyDown(document.activeElement as Element, { key: 'Tab' });
      });
      await settle();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  test('Escape closes it and focus returns to the trigger', async () => {
    const onOpenChange = renderModal();
    const { trigger } = await open();
    act(() => {
      fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    });
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(trigger).toHaveFocus();
  });

  test('the close button is named and closes it', async () => {
    renderModal();
    const { trigger } = await open();
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    });
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  test('is modal and locks page scroll until it closes', async () => {
    renderModal();
    const { dialog } = await open();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    await waitFor(() =>
      expect(document.documentElement.style.overflow).toBe('hidden'),
    );
    act(() => {
      fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    });
    await settle();
    await waitFor(() =>
      expect(document.documentElement.style.overflow).not.toBe('hidden'),
    );
  });

  test('the open modal has no axe violations', async () => {
    renderModal();
    const { dialog } = await open();
    await expectNoAxeViolations(dialog);
  });
});
