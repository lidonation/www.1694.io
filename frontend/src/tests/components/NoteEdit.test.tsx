import { startSession, clearSession } from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
import { deleteNote } from '@/services/requests/deleteNote';
import 'fake-indexeddb/auto';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { NextIntlClientProvider } from 'next-intl';
import { NoteComposer } from '@/components/dreps/notes/NoteComposer';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { setDraftOwner } from '@/lib/accountDrafts';
import { loadNoteDraft, clearNoteDraft } from '@/lib/noteDraft';
import messages from '../../../messages/en.json';
import composer from '../../../messages/note-composer.en.json';
import type { EditableNote } from '@/services/requests/getEditableNote';
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));
const state = vi.hoisted(() => ({
  save: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  ownership: 'visitor',
  push: vi.fn(),
  success: vi.fn(),
}));
vi.mock('@/hooks/usePostNewNoteMutation', () => ({
  usePostNewNoteMutation: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: state.ownership }),
}));
vi.mock('@/services/requests/deleteNote', () => ({ deleteNote: vi.fn() }));
vi.mock('@/services/requests/postUpdateDRepNote', () => ({
  postUpdateDRepNote: (...args: unknown[]) =>
    state.save({ noteId: args[0], note: args[1] }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addSuccessAlert: state.success }),
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({
    push: state.push,
    replace: state.replace,
    refresh: state.refresh,
  }),
  Link: ({ href, children, ...rest }: React.ComponentProps<'a'>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const note: EditableNote = {
  id: 7,
  author: { drepId: 2, voterId: 'drep' },
  title: 'Stored title',
  content: 'Stored note content',
  tag: ['Treasury'],
  visibility: 'delegators',
  version: 3,
  createdAt: '2026-07-07T00:00:00.000Z',
  publishedAt: '2026-07-07T00:00:00.000Z',
  editedAt: '2026-07-09T00:00:00.000Z',
  links: [],
  uploads: [],
  comments: [{ comments: [{ comments: [] }] }, {}],
};
async function mount(changes: Partial<EditableNote> = {}) {
  const view = render(
    <NextIntlClientProvider
      locale="en-GB"
      messages={{ ...messages, noteComposer: composer }}
    >
      <UnsavedChangesProvider>
        <NoteComposer targetId="drep" edit={{ ...note, ...changes }} />
      </UnsavedChangesProvider>
    </NextIntlClientProvider>,
  );
  await waitFor(() =>
    expect(document.querySelector('form')).toHaveAttribute(
      'data-draft-ready',
      'true',
    ),
  );
  return view;
}
function save() {
  fireEvent.submit(screen.getByRole('form', { name: 'Edit note' }));
}
function everyone() {
  fireEvent.click(screen.getByRole('radio', { name: /^Everyone/ }));
}
beforeEach(async () => {
  vi.clearAllMocks();
  clearSession();
  state.ownership = 'visitor';
  sessionStorage.clear();
  localStorage.clear();
  setDraftOwner('stake', 0);
  await clearNoteDraft({
    stakeAddress: 'stake',
    network: 0,
    drepId: 'drep',
    noteId: '7',
  });
  state.save.mockResolvedValue({ id: 7, version: 4 });
});
test('loads stored fields, status and editable-only versioned payload', async () => {
  await mount();
  expect(screen.getByLabelText('Title')).toHaveValue(note.title);
  expect(screen.getByText(/Published on 7 July 2026/)).toHaveTextContent(
    'last edited on 9 July 2026',
  );
  save();
  await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
  expect(state.save.mock.calls[0][0]).toEqual({
    noteId: 7,
    note: {
      title: note.title,
      content: note.content,
      tag: note.tag,
      visibility: 'delegators',
      links: [],
      attachments: [],
      version: 3,
    },
  });
  await waitFor(() =>
    expect(state.push).toHaveBeenCalledWith('/dreps/drep/notes/7'),
  );
});
test('widening shows recursive response count, defaults to Keep, cancels and then confirms once', async () => {
  await mount();
  everyone();
  expect(
    screen.getByText(/anyone can read it and its 3 responses/),
  ).toBeVisible();
  save();
  const dialog = await screen.findByRole('dialog', {
    name: 'Share this note with everyone?',
  });
  const keep = within(dialog).getByRole('button', {
    name: 'Keep delegators only',
  });
  await waitFor(() => expect(keep).toHaveFocus());
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.click(keep);
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole('radio', { name: /^Delegators only/ }),
  ).toHaveAttribute('aria-checked', 'true');
  everyone();
  save();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Share with everyone' }),
  );
  await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
  expect(state.save.mock.calls[0][0].note.visibility).toBe('everyone');
});
test('Escape restores delegators and returns focus to sharing', async () => {
  await mount();
  everyone();
  save();
  const dialog = await screen.findByRole('dialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(
    screen.getByRole('radio', { name: /^Delegators only/ }),
  ).toHaveAttribute('aria-checked', 'true');
  expect(state.save).not.toHaveBeenCalled();
});
test('narrowing saves without confirmation and explains unrecalled copies', async () => {
  await mount({ visibility: 'everyone' });
  fireEvent.click(screen.getByRole('radio', { name: /^Delegators only/ }));
  expect(screen.getByText(/cannot be recalled/)).toBeVisible();
  save();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
test('first publication and a previously published private note use different success receipts', async () => {
  const view = await mount({ visibility: 'myself', publishedAt: null });
  expect(
    screen.getByRole('button', { name: 'Save for only me' }),
  ).toBeVisible();
  everyone();
  save();
  await waitFor(() =>
    expect(state.success).toHaveBeenCalledWith('Note published'),
  );
  view.unmount();
  state.success.mockClear();
  await mount({ visibility: 'myself' });
  everyone();
  save();
  await waitFor(() =>
    expect(state.success).toHaveBeenCalledWith('Changes saved'),
  );
});
test('server conflict keeps work, offers current note and prevents retrying a stale version', async () => {
  state.save.mockRejectedValue({
    response: { status: 409, data: { currentVersion: 4 } },
  });
  await mount();
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'My unsent work' },
  });
  save();
  expect(await screen.findByText(/changed or was deleted/)).toBeVisible();
  expect(screen.getByLabelText('Title')).toHaveValue('My unsent work');
  expect(
    screen.getByRole('link', { name: 'View the current version' }),
  ).toHaveAttribute('href', '/dreps/drep/notes/7');
  save();
  expect(state.save).toHaveBeenCalledOnce();
});
test('failure retains fields and saving prevents duplicate requests', async () => {
  let reject!: (e: unknown) => void;
  state.save.mockImplementation(
    () =>
      new Promise((_r, j) => {
        reject = j;
      }),
  );
  await mount();
  save();
  save();
  expect(state.save).toHaveBeenCalledOnce();
  expect(
    screen
      .getAllByRole('status')
      .some((el) => el.textContent?.includes('Saving your changes')),
  ).toBe(true);
  await act(async () => reject({ response: { status: 500 } }));
  expect(screen.getByLabelText('Title')).toHaveValue(note.title);
  expect(screen.getByText(/changes were not saved/)).toBeVisible();
});
test('SDK agent can discover and change the edit fields', async () => {
  await mount();
  const agent = createAgent();
  const result = await agent.act({
    steps: [{ ref: 'Title', action: 'setValue', args: ['Agent edited title'] }],
  });
  expect(result.ok).toBe(true);
  expect(screen.getByLabelText('Title')).toHaveValue('Agent edited title');
  for (const c of agent
    .snapshot()
    .filter((c) => !c.offPage && c.component !== 'more'))
    expect(c.label).toBeTruthy();
});

test('confirmation cannot be dismissed or submitted twice during its update', async () => {
  let resolve!: (value: unknown) => void;
  state.save.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await mount();
  everyone();
  save();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Share with everyone' }),
  );
  const dialog = screen.getByRole('dialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Keep delegators only' }));
  expect(dialog).toBeVisible();
  expect(state.save).toHaveBeenCalledOnce();
  await act(async () => resolve({ id: 7, version: 4 }));
});

test('editing does not erase an uncertain new-note request for the same author', async () => {
  const key = 'account-draft:0:stake:note-request:drep';
  sessionStorage.setItem(key, 'uncertain-create');
  await mount();
  save();
  await waitFor(() => expect(state.push).toHaveBeenCalled());
  expect(sessionStorage.getItem(key)).toBe('uncertain-create');
});

test('success feedback survives refused device storage', async () => {
  const { keepNoteSaveReceipt, hasNoteSaveReceipt, clearNoteSaveReceipt } =
    await import('@/lib/noteEdit');
  const write = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new Error('Storage refused');
    });
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('Storage refused');
  });
  try {
    keepNoteSaveReceipt('99');
    expect(hasNoteSaveReceipt('99')).toBe(true);
    clearNoteSaveReceipt('99');
    expect(hasNoteSaveReceipt('99')).toBe(false);
  } finally {
    write.mockRestore();
    read.mockRestore();
  }
});

test('Edit opens confirmation only, uses the stored title and flushes its device draft on success', async () => {
  state.ownership = 'owner-claimed';
  startSession({
    stakeKey: 'stake',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00.000Z',
  });
  vi.mocked(deleteNote).mockResolvedValue(undefined);
  await mount();
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Unsent changed title' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Delete note: Stored title' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Delete this note?',
  });
  expect(dialog).toHaveTextContent('Stored title');
  expect(dialog).toHaveTextContent('3 responses and its reactions');
  expect(deleteNote).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete note' }));
  await waitFor(() =>
    expect(state.replace).toHaveBeenCalledWith('/dreps/drep/notes'),
  );
  expect(
    await loadNoteDraft({
      stakeAddress: 'stake',
      network: 0,
      drepId: 'drep',
      noteId: '7',
    }),
  ).toBeNull();
  expect(state.save).not.toHaveBeenCalled();
});
