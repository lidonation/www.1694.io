import Link from 'next/link';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import messages from '../../../messages/en.json';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import NewNoteForm from '@/components/organisms/NewNoteForm';
import UpdateNoteForm from '@/components/organisms/UpdateNoteForm';
import { captureDraftKey, setDraftOwner } from '@/lib/accountDrafts';
const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  target: '',
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () =>
    new URLSearchParams(mocks.target ? { drep: mocks.target } : {}),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: 'owner-claimed' }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      dRepIdBech32: 'drep',
      stakeKey: 'hex',
      isDRep: true,
      isConnected: true,
    },
  }),
  useModals: () => ({ openModal: vi.fn() }),
  ModalType: { DREP_ERROR: 'drep' },
}));
vi.mock('@/lib/cardano/address', () => ({ addressHexToBech32: () => 'stake' }));
vi.mock('@/hooks/usePostNewNoteMutation', () => ({
  usePostNewNoteMutation: () => ({ mutateAsync: mocks.mutate }),
}));
vi.mock('@/hooks/usePostUpdateNoteMutation', () => ({
  usePostUpdateNoteMutation: () => ({ mutateAsync: mocks.mutate }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: mocks.success,
    addErrorAlert: mocks.error,
  }),
}));
function Fields({ register }: { register: (name: string) => object }) {
  return (
    <>
      <input aria-label="Title" {...register('postTitle')} />
      <textarea aria-label="Text" {...register('postText')} />
      <input aria-label="Sharing" {...register('postVisibility')} />
      <button type="submit">Save note</button>
    </>
  );
}
vi.mock('@/components/molecules/NewNotePostForm', () => ({
  default: (props: { register: (name: string) => object }) => (
    <Fields {...props} />
  ),
}));
vi.mock('@/components/molecules/UpdateNotePostForm', () => ({
  default: (props: { register: (name: string) => object }) => (
    <Fields {...props} />
  ),
}));
const router = {
  bfcacheId: 'test',
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
const initial = {
  title: 'Saved title',
  content: 'Saved content here',
  tag: [],
  visibility: 'myself',
  version: 3,
};
function mount(update: boolean, values: typeof initial | null = initial) {
  return render(
    <AppRouterContext.Provider value={router}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <UnsavedChangesProvider>
          {update ? (
            <UpdateNoteForm noteId={7} initialValues={values} />
          ) : (
            <NewNoteForm />
          )}
          <Link href="/en/learn">Leave editor</Link>
        </UnsavedChangesProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
}
const unload = () =>
  fireEvent(window, new Event('beforeunload', { cancelable: true }));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.target = '';
  localStorage.clear();
  sessionStorage.clear();
  setDraftOwner('stake', 0);
  mocks.mutate.mockResolvedValue({ noteAdded: 7, version: 4 });
});
for (const update of [false, true]) {
  const name = update ? 'edit' : 'new';
  test(`${name}: initial form is clean, edits warn, successful save is clean and clears device draft`, async () => {
    mount(update);
    expect(unload()).toBe(true);
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Changed title' },
    });
    fireEvent.change(screen.getByLabelText('Text'), {
      target: { value: 'Changed content here' },
    });
    fireEvent.change(screen.getByLabelText('Sharing'), {
      target: { value: 'myself' },
    });
    expect(unload()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalled());
    expect(unload()).toBe(true);
    expect(
      localStorage.getItem(
        captureDraftKey()(`form:${update ? 'note:7' : 'new-note:drep'}`)!,
      ),
    ).toBeNull();
    expect(
      sessionStorage.getItem(
        captureDraftKey()(`form:${update ? 'note:7' : 'new-note:drep'}`)!,
      ),
    ).toBeNull();
    if (!update)
      expect(router.push).toHaveBeenCalledWith(
        '/dreps/workflow/notes/7/update',
        undefined,
      );
    fireEvent.change(screen.getByLabelText('Text'), {
      target: { value: 'Another unsent edit' },
    });
    expect(unload()).toBe(false);
  });
  test(`${name}: restored draft is dirty, including after server seed arrives`, async () => {
    localStorage.setItem(
      captureDraftKey()(`form:${update ? 'note:7' : 'new-note:drep'}`)!,
      JSON.stringify({
        postTitle: 'Device draft',
        postText: 'Unsent content here',
        postTag: [],
        postVisibility: 'myself',
      }),
    );
    const view = mount(update, update ? null : initial);
    if (update) expect(screen.getByLabelText('Title')).toBeDisabled();
    if (update)
      view.rerender(
        <AppRouterContext.Provider value={router}>
          <NextIntlClientProvider locale="en" messages={messages}>
            <UnsavedChangesProvider>
              <UpdateNoteForm noteId={7} initialValues={initial} />
              <Link href="/en/learn">Leave editor</Link>
            </UnsavedChangesProvider>
          </NextIntlClientProvider>
        </AppRouterContext.Provider>,
      );
    await waitFor(() =>
      expect(screen.getByLabelText('Title')).toHaveValue('Device draft'),
    );
    if (update) expect(screen.getByLabelText('Title')).toBeEnabled();
    expect(unload()).toBe(false);
    fireEvent.click(screen.getByText('Leave editor'));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(
      'Leave without saving?',
    );
  });
  test(`${name}: a failed save keeps the warning and device text`, async () => {
    mocks.mutate.mockRejectedValue(new Error('offline'));
    mount(update);
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Changed title' },
    });
    fireEvent.change(screen.getByLabelText('Text'), {
      target: { value: 'Changed content here' },
    });
    fireEvent.change(screen.getByLabelText('Sharing'), {
      target: { value: 'myself' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalled());
    expect(unload()).toBe(false);
    expect(screen.getByLabelText('Text')).toHaveValue('Changed content here');
  });
}
test('reverting edits to the server baseline leaves no unsaved work', () => {
  mount(true);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Changed title' },
  });
  expect(unload()).toBe(false);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: initial.title },
  });
  expect(unload()).toBe(true);
});

test('a selected-profile restored draft remains dirty and clears only its own saved draft', async () => {
  mocks.target = 'second-profile';
  const draftKey = captureDraftKey()('form:new-note:second-profile')!;
  const firstProfileKey = captureDraftKey()('form:new-note:drep')!;
  const firstProfileDraft = JSON.stringify({
    postTitle: 'First profile draft',
  });
  localStorage.setItem(firstProfileKey, firstProfileDraft);
  localStorage.setItem(
    draftKey,
    JSON.stringify({
      postTitle: 'Selected profile draft',
      postText: 'Selected profile unsent content',
      postTag: [],
      postVisibility: 'myself',
    }),
  );
  mount(false);
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).toHaveValue(
      'Selected profile draft',
    ),
  );
  expect(unload()).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(mocks.success).toHaveBeenCalled());
  expect(mocks.mutate).toHaveBeenCalledWith({
    note: expect.objectContaining({ idempotencyKey: expect.any(String) }),
  });
  expect(unload()).toBe(true);
  expect(localStorage.getItem(draftKey)).toBeNull();
  expect(sessionStorage.getItem(draftKey)).toBeNull();
  expect(localStorage.getItem(firstProfileKey)).toBe(firstProfileDraft);
});

test('new: retry retains its key after an uncertain failure', async () => {
  mocks.mutate.mockRejectedValueOnce(new Error('timeout'));
  mount(false);
  for (const [label, value] of [
    ['Title', 'A useful title'],
    ['Text', 'A useful body here'],
    ['Sharing', 'myself'],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalled());
  const first = mocks.mutate.mock.calls[0][0].note.idempotencyKey;
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(mocks.success).toHaveBeenCalled());
  expect(mocks.mutate.mock.calls[1][0].note.idempotencyKey).toBe(first);
});
test('edit: sends the loaded version and advances only after a successful save', async () => {
  mount(true);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'First edit' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(mocks.success).toHaveBeenCalledTimes(1));
  expect(mocks.mutate.mock.calls[0][0].note.version).toBe(3);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Second edit' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(mocks.success).toHaveBeenCalledTimes(2));
  expect(mocks.mutate.mock.calls[1][0].note.version).toBe(4);
});
test('edit: a conflict preserves text and reports the server problem', async () => {
  mocks.mutate.mockRejectedValueOnce({
    response: { data: { message: 'Load the current version before saving.' } },
  });
  mount(true);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Unsent edit' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() =>
    expect(mocks.error).toHaveBeenCalledWith(
      'Load the current version before saving.',
    ),
  );
  expect(screen.getByLabelText('Title')).toHaveValue('Unsent edit');
  expect(unload()).toBe(false);
});
