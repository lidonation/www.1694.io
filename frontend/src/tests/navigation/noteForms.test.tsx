import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import UpdateNoteForm from '@/components/organisms/UpdateNoteForm';
import { setDraftOwner } from '@/lib/accountDrafts';
import type { NoteComposerValues } from '@/lib/noteComposer.types';
import { clearNoteDraft, loadNoteDraft, saveNoteDraft } from '@/lib/noteDraft';
const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  save: vi.fn(),
  authenticated: true,
  stake: 'stake',
  push: vi.fn(),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: 'visitor' }),
}));
vi.mock('@/services/requests/getEditableNote', () => ({
  getEditableNote: mocks.read,
}));
vi.mock('@/services/requests/postUpdateDRepNote', () => ({
  postUpdateDRepNote: (...args: unknown[]) => mocks.save(...args),
}));
vi.mock('@/hooks/usePostNewNoteMutation', () => ({
  usePostNewNoteMutation: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: mocks.authenticated,
    accountInfo: { stakeKeyBech32: mocks.stake },
    requestSignIn: vi.fn(),
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addSuccessAlert: vi.fn() }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  Link: ({ href, children, ...rest }: React.ComponentProps<'a'>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const initial = {
  id: 7,
  title: 'Saved title',
  content: 'Saved content here',
  tag: [],
  visibility: 'myself',
  version: 3,
  createdAt: '2026-07-07T00:00:00.000Z',
  publishedAt: null,
  editedAt: null,
  author: { drepId: 2, voterId: 'drep' },
  links: [],
  uploads: [],
  comments: [],
};
function editor(noteId = 7) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <UnsavedChangesProvider>
        <UpdateNoteForm noteId={noteId} />
      </UnsavedChangesProvider>
    </NextIntlClientProvider>
  );
}
const scope = {
  stakeAddress: 'stake',
  network: 0,
  drepId: 'drep',
  noteId: '7',
};
const deviceDraft = (
  postTitle: string,
  postText = 'Unsent content here',
): NoteComposerValues => ({
  postTitle,
  postText,
  postTag: [],
  postVisibility: 'myself',
  links: [],
  uploads: [],
});
const ready = () =>
  waitFor(() => expect(screen.getByLabelText('Title')).toBeEnabled());
const unload = () =>
  fireEvent(window, new Event('beforeunload', { cancelable: true }));
const save = () =>
  fireEvent.submit(screen.getByRole('form', { name: 'Edit note' }));
beforeEach(async () => {
  vi.clearAllMocks();
  mocks.authenticated = true;
  mocks.stake = 'stake';
  sessionStorage.clear();
  localStorage.clear();
  setDraftOwner('stake', 0);
  await clearNoteDraft(scope);
  mocks.read.mockResolvedValue(initial);
  mocks.save.mockResolvedValue({ id: 7, version: 4 });
});
test('no fields exist before the owner-only answer; failed authorization never renders fields', async () => {
  let reject!: (e: unknown) => void;
  mocks.read.mockImplementation(
    () =>
      new Promise((_r, j) => {
        reject = j;
      }),
  );
  render(editor());
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
  reject({ response: { status: 404 } });
  expect(await screen.findByText('This note is not available')).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});
test('a malformed route ID is unavailable without a request or a retry loop', () => {
  render(editor(Number('abc')));
  expect(mocks.read).not.toHaveBeenCalled();
  expect(screen.getByText('This note is not available')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});
test('signed-out edit does not request content', () => {
  mocks.authenticated = false;
  render(editor());
  expect(mocks.read).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});
test('account change removes old authorized text immediately and ignores its late read', async () => {
  const view = render(editor());
  expect(await screen.findByLabelText('Title')).toHaveValue(initial.title);
  mocks.stake = 'another';
  mocks.read.mockReturnValue(new Promise(() => {}));
  view.rerender(editor());
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
});
test('initial form is clean, edits warn, save clears the device draft', async () => {
  render(editor());
  await ready();
  expect(unload()).toBe(true);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Changed title' },
  });
  expect(unload()).toBe(false);
  await waitFor(async () =>
    expect((await loadNoteDraft(scope))?.values.postTitle).toBe(
      'Changed title',
    ),
  );
  save();
  await waitFor(() => expect(mocks.push).toHaveBeenCalled());
  expect(unload()).toBe(true);
  expect(await loadNoteDraft(scope)).toBeNull();
});
test('restores device text for the note and leaves it dirty', async () => {
  await saveNoteDraft(scope, deviceDraft('Device draft'), 3);
  render(editor());
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).toHaveValue('Device draft'),
  );
  expect(unload()).toBe(false);
});
test('new typing records the loaded version with the device draft', async () => {
  render(editor());
  await ready();
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Typed on version three' },
  });
  await waitFor(async () =>
    expect((await loadNoteDraft(scope))?.baseVersion).toBe(3),
  );
});
test('a draft started from an older version saves against that version and reports the conflict', async () => {
  await saveNoteDraft(scope, deviceDraft('Stale device draft'), 2);
  mocks.save.mockRejectedValue({ response: { status: 409 } });
  render(editor());
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).toHaveValue('Stale device draft'),
  );
  await ready();
  save();
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
  expect(mocks.save.mock.calls[0][1].version).toBe(2);
  expect(await screen.findByText(/changed or was deleted/)).toBeVisible();
  expect(screen.getByLabelText('Title')).toHaveValue('Stale device draft');
});
test('discarding a stale draft saves against the loaded version again', async () => {
  await saveNoteDraft(scope, deviceDraft('Stale device draft'), 2);
  render(editor());
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).toHaveValue('Stale device draft'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Discard this draft' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).toHaveValue(initial.title),
  );
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Fresh edit' },
  });
  save();
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
  expect(mocks.save.mock.calls[0][1].version).toBe(3);
});
test('failed save preserves dirty work and its device copy', async () => {
  mocks.save.mockRejectedValue({ response: { status: 500 } });
  render(editor());
  await ready();
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Unsent edit' },
  });
  save();
  expect(await screen.findByText(/changes were not saved/)).toBeVisible();
  expect(unload()).toBe(false);
  expect(screen.getByLabelText('Title')).toHaveValue('Unsent edit');
  await waitFor(async () =>
    expect((await loadNoteDraft(scope))?.values.postTitle).toBe('Unsent edit'),
  );
});
test('reverting edits to the server baseline removes the warning', async () => {
  render(editor());
  await screen.findByLabelText('Title');
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Changed' },
  });
  expect(unload()).toBe(false);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: initial.title },
  });
  expect(unload()).toBe(true);
});
