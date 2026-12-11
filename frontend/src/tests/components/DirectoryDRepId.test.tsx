import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import DirectoryDRepId from '@/components/molecules/DirectoryDRepId';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const other = 'drep1ytfwpmt2fvdnyvlswyjyggpf8unnamedexample0000000000';
const writeText = vi.fn();
const toast = vi.fn();
const named = `YUTA (${shortenDRepId(id)})`;
const agent = createAgent();
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addSuccessAlert: toast }),
}));
beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  toast.mockClear();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});
afterEach(() => vi.useRealTimers());

function rows() {
  return renderUi(
    <>
      <DirectoryDRepId id={id} name="YUTA" />
      <DirectoryDRepId id={other} />
      <button>Outside</button>
      <div tabIndex={-1} data-testid="landmark">
        <p>Inert text</p>
      </div>
    </>,
  );
}

test('copies the whole ID and confirms only that row for two seconds, without a toast', async () => {
  vi.useFakeTimers();
  rows();
  await act(async () =>
    fireEvent.click(
      screen.getByRole('button', { name: `Copy DRep ID ${named}` }),
    ),
  );
  expect(writeText).toHaveBeenCalledWith(id);
  expect(
    screen.getByRole('button', {
      name: `Copy DRep ID ${shortenDRepId(other)}`,
    }),
  ).toBeEnabled();
  expect(
    screen.getAllByRole('status').filter((el) => el.textContent),
  ).toHaveLength(1);
  expect(screen.getByText('Copied')).toBeVisible();
  expect(toast).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1999));
  expect(
    screen.queryByRole('button', { name: `Copy DRep ID ${named}` }),
  ).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(
    screen.getByRole('button', { name: `Copy DRep ID ${named}` }),
  ).toBeEnabled();
});

test('opens on press only, names the panel, and restores ID focus on Escape', async () => {
  rows();
  const trigger = screen.getByRole('button', {
    name: `Show full DRep ID ${shortenDRepId(id)}`,
  });
  expect(trigger).toHaveAccessibleDescription('YUTA');
  act(() => trigger.focus());
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(trigger);
  const panel = await screen.findByRole('dialog', {
    name: 'Full DRep ID (CIP-129)',
  });
  expect(panel).toHaveTextContent(id);
  await expectNoAxeViolations(panel);
  expect(within(panel).getByText(id)).toHaveAttribute('dir', 'ltr');
  fireEvent.keyDown(panel, { key: 'Escape' });
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('outside press on inert content, even inside a focusable landmark, returns focus to its ID', async () => {
  rows();
  const trigger = screen.getByRole('button', {
    name: `Show full DRep ID ${shortenDRepId(id)}`,
  });
  fireEvent.click(trigger);
  const panel = await screen.findByRole('dialog');
  await waitFor(() => expect(panel).toHaveFocus());
  const inert = screen.getByText('Inert text');
  fireEvent.pointerDown(inert, { button: 0 });
  await Promise.resolve();
  act(() => screen.getByTestId('landmark').focus());
  fireEvent.pointerUp(inert, { button: 0 });
  fireEvent.click(inert);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(trigger).toHaveFocus());
});

test('outside press on another control closes the panel without taking focus from it', async () => {
  rows();
  fireEvent.click(
    screen.getByRole('button', {
      name: `Show full DRep ID ${shortenDRepId(id)}`,
    }),
  );
  const panel = await screen.findByRole('dialog');
  await waitFor(() => expect(panel).toHaveFocus());
  const outside = screen.getByRole('button', { name: 'Outside' });
  fireEvent.pointerDown(outside, { button: 0 });
  await Promise.resolve();
  act(() => outside.focus());
  fireEvent.pointerUp(outside, { button: 0 });
  fireEvent.click(outside);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(outside).toHaveFocus();
});

test('failed clipboard write reveals selectable ID; panel copy uses the same row confirmation', async () => {
  writeText.mockRejectedValueOnce(new Error('denied'));
  rows();
  fireEvent.click(
    screen.getByRole('button', { name: `Copy DRep ID ${named}` }),
  );
  const panel = await screen.findByRole('dialog');
  expect(panel).toHaveTextContent(id);
  fireEvent.click(
    within(panel).getByRole('button', {
      name: `Copy DRep ID ${named} from full ID panel`,
    }),
  );
  await waitFor(() => expect(within(panel).getByText('Copied')).toBeVisible());
  expect(writeText).toHaveBeenLastCalledWith(id);
  expect(
    screen.getAllByRole('status').filter((el) => el.textContent),
  ).toHaveLength(1);
});

test('an agent can discover and operate the named ID and copy controls', async () => {
  rows();
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries) expect(entry.label).toBeTruthy();
  expect(entries.map((entry) => entry.label)).toContain(
    `Show full DRep ID ${shortenDRepId(id)}`,
  );
  const result = await agent.act({
    steps: [{ ref: `Show full DRep ID ${shortenDRepId(id)}`, action: 'open' }],
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(await screen.findByRole('dialog')).toHaveTextContent(id);
  const copy = await agent.act({
    steps: [
      { ref: `Copy DRep ID ${named} from full ID panel`, action: 'press' },
    ],
  });
  expect(copy.ok, copy.error?.message).toBe(true);
  expect(writeText).toHaveBeenCalledWith(id);
});

test('an in-flight copy cannot reopen a recycled row with another ID', async () => {
  let reject!: (error: Error) => void;
  writeText.mockImplementationOnce(
    () =>
      new Promise<void>((_, fail) => {
        reject = fail;
      }),
  );
  const view = renderUi(<DirectoryDRepId id={id} name="YUTA" />);
  fireEvent.click(
    screen.getByRole('button', { name: `Copy DRep ID ${named}` }),
  );
  view.unmount();
  renderUi(<DirectoryDRepId id={other} />);
  await act(async () => reject(new Error('denied')));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Copied')).toBeNull();
});

test('DReps sharing a name still have distinct copy controls', () => {
  renderUi(
    <>
      <DirectoryDRepId id={id} name="YUTA" />
      <DirectoryDRepId id={other} name="YUTA" />
    </>,
  );
  const buttons = screen.getAllByRole('button', { name: /^Copy DRep ID YUTA/ });
  expect(
    new Set(buttons.map((button) => button.getAttribute('aria-label'))).size,
  ).toBe(2);
});

test('opening another row ID does not let the previous close steal its focus', async () => {
  rows();
  fireEvent.click(
    screen.getByRole('button', {
      name: `Show full DRep ID ${shortenDRepId(id)}`,
    }),
  );
  await screen.findByRole('dialog');
  const next = screen.getByRole('button', {
    name: `Show full DRep ID ${shortenDRepId(other)}`,
  });
  fireEvent.pointerDown(next, { button: 0 });
  act(() => next.focus());
  fireEvent.pointerUp(next, { button: 0 });
  fireEvent.click(next);
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  const panel = screen.getByRole('dialog');
  expect(panel).toHaveTextContent(other);
  expect(panel).toHaveFocus();
});
