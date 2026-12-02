import * as noteDraft from '@/lib/noteDraft';
import { readNoteDeleteReceipt } from '@/lib/noteDeletion';
import { NoteDeleteMessages } from '@/components/dreps/notes/DeleteNote';
import { NoteDeletedBanner } from '@/components/dreps/notes/NoteDeletedBanner';
import { createAgent } from '@ui-sdk/react/agent';
import { setDraftOwner, accountDraftKey } from '@/lib/accountDrafts';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NoteOwnerActions } from '@/components/dreps/notes/NoteOwnerActions';
import en from '../../../messages/en.json';
import profileNotes from '../../../messages/profile-notes.en.json';
const controls = vi.hoisted(() => ({
  state: 'owner-claimed',
  generation: 1 as number | null,
  remove: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: controls.state }),
}));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => controls.generation,
}));
vi.mock('@/services/requests/deleteNote', () => ({
  deleteNote: controls.remove,
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: controls.generation !== null }),
}));
vi.mock('@/navigation', () => ({
  useRouter: () => controls,
  Link: ({ children, href, ...props }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/votes/NoteRationaleEntry', () => ({
  NoteRationaleEntry: () => null,
}));
function mount(panel = false, responseCount = 8) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ ...en, profileNotes }}>
      <NoteOwnerActions
        panel={panel}
        drepId="drep1author"
        noteId={7}
        title="Treasury"
        responseCount={responseCount}
      />
    </NextIntlClientProvider>,
  );
}
beforeEach(() => {
  controls.state = 'owner-claimed';
  controls.generation = 1;
  controls.remove.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  setDraftOwner(null, 0);
  sessionStorage.clear();
  localStorage.clear();
});
test.each([false, true])(
  'card and Manage open confirmation without deleting (panel=%s)',
  async (panel) => {
    mount(panel);
    const trigger = screen.getByRole('button', { name: /Delete.*Treasury/ });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete this note?',
    });
    expect(within(dialog).getByText('Treasury')).toBeVisible();
    expect(dialog).toHaveTextContent('This cannot be undone.');
    expect(dialog).toHaveTextContent('8 responses and its reactions');
    expect(dialog).toHaveTextContent('It is on chain and stays there.');
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toHaveFocus(),
    );
    expect(controls.remove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(controls.remove).not.toHaveBeenCalled();
  },
);
test.each(['Cancel', 'Close', 'Escape'])(
  '%s leaves the note and interactions unchanged',
  async (action) => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Delete.*Treasury/ }));
    const dialog = await screen.findByRole('dialog');
    if (action === 'Escape')
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    else fireEvent.click(within(dialog).getByRole('button', { name: action }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(controls.remove).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Edit' })).toBeVisible();
  },
);
test('zero responses omits the response clause, never the permanent warning or reactions', async () => {
  mount(false, 0);
  fireEvent.click(screen.getByRole('button', { name: /Delete.*Treasury/ }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).not.toHaveTextContent('responses');
  expect(dialog).toHaveTextContent('together with its reactions.');
});
test('confirmation sends once, pending ignores Escape, then navigates to owner Notes', async () => {
  const pending = Promise.withResolvers<void>();
  controls.remove.mockReturnValue(pending.promise);
  mount();
  fireEvent.click(screen.getByRole('button', { name: /Delete.*Treasury/ }));
  const dialog = await screen.findByRole('dialog');
  const confirm = within(dialog).getByRole('button', { name: 'Delete note' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  fireEvent.keyDown(confirm, { key: 'Escape' });
  expect(controls.remove).toHaveBeenCalledExactlyOnceWith(7, 1);
  expect(dialog).toBeVisible();
  await act(async () => pending.resolve());
  await waitFor(() =>
    expect(controls.replace).toHaveBeenCalledWith('/dreps/drep1author/notes'),
  );
  expect(controls.refresh).toHaveBeenCalledOnce();
});
test('failure retains the page; Try again retries only the confirmed request', async () => {
  controls.remove.mockRejectedValueOnce(new Error('offline'));
  mount();
  fireEvent.click(screen.getByRole('button', { name: /Delete.*Treasury/ }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete note' }));
  expect(
    await screen.findByRole('dialog', { name: 'Could not delete' }),
  ).toHaveTextContent('The note is unchanged and still visible.');
  expect(
    screen.getByRole('link', { name: 'Edit', hidden: true }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(controls.remove).toHaveBeenCalledTimes(2));
});
test.each([
  'visitor',
  'not-owner',
  'owner-unclaimed',
  'checking',
  'unavailable',
])('%s has no delete control', (state) => {
  controls.state = state;
  mount();
  expect(
    screen.queryByRole('button', { name: /Delete/ }),
  ).not.toBeInTheDocument();
});

test('old-session completion never navigates or clears the old edit draft after wallet change', async () => {
  setDraftOwner('stake_old', 0);
  const key = accountDraftKey('form:note:7')!;
  sessionStorage.setItem(key, 'keep unsent work');
  const pending = Promise.withResolvers<void>();
  controls.remove.mockReturnValue(pending.promise);
  mount();
  fireEvent.click(screen.getByRole('button', { name: /Delete.*Treasury/ }));
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', {
      name: 'Delete note',
    }),
  );
  controls.generation = 2;
  setDraftOwner('stake_new', 0);
  await act(async () => pending.resolve());
  expect(controls.replace).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(key)).toBe('keep unsent work');
});

let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });
test('UI SDK exposes named controls and refuses destructive action until approved', async () => {
  approve = false;
  mount();
  const snapshot = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of snapshot) expect(entry.label).toBeTruthy();
  expect(snapshot.map((entry) => entry.label)).toContain('Delete: Treasury');
  await act(async () => {
    await agent.act({ steps: [{ ref: 'Delete: Treasury', action: 'press' }] });
  });
  expect(await screen.findByRole('dialog')).toBeVisible();
  const step = {
    steps: [
      { ref: 'Delete this note?', action: 'press', args: ['Delete note'] },
    ],
  };
  let result;
  await act(async () => {
    result = await agent.act(step);
  });
  expect(result.ok).toBe(false);
  expect(controls.remove).not.toHaveBeenCalled();
  approve = true;
  if (!screen.queryByRole('dialog')) {
    await act(async () => {
      await agent.act({
        steps: [{ ref: 'Delete: Treasury', action: 'press' }],
      });
    });
  }
  await screen.findByRole('dialog');
  await act(async () => {
    result = await agent.act(step);
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(controls.remove).toHaveBeenCalledOnce();
});

test('device-storage failure warns without claiming the successful server delete failed', async () => {
  setDraftOwner('stake_cleanup', 0);
  vi.spyOn(noteDraft, 'clearNoteDraft').mockResolvedValue(false);
  mount();
  fireEvent.click(screen.getByRole('button', { name: /Delete.*Treasury/ }));
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', {
      name: 'Delete note',
    }),
  );
  await waitFor(() => expect(controls.replace).toHaveBeenCalled());
  const receipt = readNoteDeleteReceipt('drep1author');
  expect(receipt?.draftClearFailed).toBe(true);
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <NoteDeleteMessages>
        <NoteDeletedBanner note={receipt} />
      </NoteDeleteMessages>
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('Note deleted.')).toBeVisible();
  expect(screen.getByText('Device draft not cleared')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('confirmation and failure keep their narrow cap and opt into the wide note-dialog cap', async () => {
  controls.remove.mockRejectedValue(new Error('offline'));
  mount();
  fireEvent.click(screen.getByRole('button', { name: /Delete.*Treasury/ }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveClass('max-w-120', 'wide:max-w-130');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete note' }));
  await screen.findByRole('button', { name: 'Try again' });
  expect(dialog).toHaveClass('max-w-120', 'wide:max-w-130');
});
