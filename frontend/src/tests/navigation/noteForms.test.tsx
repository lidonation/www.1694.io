import 'fake-indexeddb/auto';
import { saveNoteDraft, clearNoteDraft, loadNoteDraft } from '@/lib/noteDraft';
import Link from 'next/link';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import messages from '../../../messages/en.json';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import UpdateNoteForm from '@/components/organisms/UpdateNoteForm';
import { setDraftOwner } from '@/lib/accountDrafts';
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
function Fields({
  register,
  draftStatus,
}: {
  register: (name: string) => object;
  draftStatus?: React.ReactNode;
}) {
  return (
    <>
      {draftStatus}
      <input aria-label="Title" {...register('postTitle')} />
      <textarea aria-label="Text" {...register('postText')} />
      <input aria-label="Sharing" {...register('postVisibility')} />
      <button type="submit">Save note</button>
    </>
  );
}
vi.mock('@/components/molecules/UpdateNotePostForm', () => ({
  default: (props: {
    register: (name: string) => object;
    draftStatus?: React.ReactNode;
  }) => <Fields {...props} />,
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
          {update ? <UpdateNoteForm noteId={7} initialValues={values} /> : null}
          <Link href="/en/learn">Leave editor</Link>
        </UnsavedChangesProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
}
const unload = () =>
  fireEvent(window, new Event('beforeunload', { cancelable: true }));
beforeEach(async () => {
  vi.clearAllMocks();
  mocks.target = '';
  localStorage.clear();
  sessionStorage.clear();
  setDraftOwner('stake', 0);
  await clearNoteDraft({
    stakeAddress: 'stake',
    network: 0,
    drepId: 'drep',
    noteId: '7',
  });
  mocks.mutate.mockResolvedValue({ noteAdded: 7, version: 4 });
});
for (const update of [true]) {
  const name = update ? 'edit' : 'new';
  test(`${name}: initial form is clean, edits warn, successful save is clean and clears device draft`, async () => {
    mount(update);
    await waitFor(() => expect(screen.getByLabelText('Title')).toBeEnabled());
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
      await loadNoteDraft({
        stakeAddress: 'stake',
        network: 0,
        drepId: 'drep',
        noteId: '7',
      }),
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
    await saveNoteDraft(
      { stakeAddress: 'stake', network: 0, drepId: 'drep', noteId: '7' },
      {
        postTitle: 'Device draft',
        postText: 'Unsent content here',
        postTag: [],
        postVisibility: 'myself',
        links: [],
        uploads: [],
      },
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
    await waitFor(() => expect(screen.getByLabelText('Title')).toBeEnabled());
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
    await waitFor(async () =>
      expect(
        (
          await loadNoteDraft({
            stakeAddress: 'stake',
            network: 0,
            drepId: 'drep',
            noteId: '7',
          })
        )?.values.postText,
      ).toBe('Changed content here'),
    );
  });
}
test('reverting edits to the server baseline leaves no unsaved work', async () => {
  mount(true);
  await waitFor(() => expect(screen.getByLabelText('Title')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Changed title' },
  });
  expect(unload()).toBe(false);
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: initial.title },
  });
  expect(unload()).toBe(true);
});

test('edit: sends the loaded version and advances only after a successful save', async () => {
  mount(true);
  await waitFor(() => expect(screen.getByLabelText('Title')).toBeEnabled());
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
  await waitFor(() => expect(screen.getByLabelText('Title')).toBeEnabled());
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
test('edit: a draft started from an older version saves against that version', async () => {
  const scope = {
    stakeAddress: 'stake',
    network: 0,
    drepId: 'drep',
    noteId: '7',
  };
  await saveNoteDraft(
    scope,
    {
      postTitle: 'Stale device draft',
      postText: 'Written before another edit',
      postTag: [],
      postVisibility: 'myself',
      links: [],
      uploads: [],
    },
    2,
  );
  mount(true);
  await waitFor(() =>
    expect(screen.getByLabelText('Title')).toHaveValue('Stale device draft'),
  );
  fireEvent.change(screen.getByLabelText('Text'), {
    target: { value: 'Still based on version two' },
  });
  await waitFor(async () =>
    expect((await loadNoteDraft(scope))?.values.postText).toBe(
      'Still based on version two',
    ),
  );
  expect((await loadNoteDraft(scope))?.baseVersion).toBe(2);
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(1));
  // The server rejects version 2 because version 3 is published: no lost update.
  expect(mocks.mutate.mock.calls[0][0].note.version).toBe(2);
});
test('edit: new typing records the loaded version with the device draft', async () => {
  const scope = {
    stakeAddress: 'stake',
    network: 0,
    drepId: 'drep',
    noteId: '7',
  };
  mount(true);
  await waitFor(() => expect(screen.getByLabelText('Title')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Typed on version three' },
  });
  await waitFor(async () =>
    expect((await loadNoteDraft(scope))?.baseVersion).toBe(3),
  );
});
test('edit: discarding a stale draft saves against the published version again', async () => {
  await saveNoteDraft(
    { stakeAddress: 'stake', network: 0, drepId: 'drep', noteId: '7' },
    {
      postTitle: 'Stale device draft',
      postText: 'Written before another edit',
      postTag: [],
      postVisibility: 'myself',
      links: [],
      uploads: [],
    },
    2,
  );
  mount(true);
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
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(1));
  expect(mocks.mutate.mock.calls[0][0].note.version).toBe(3);
});
