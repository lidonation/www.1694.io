import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import NewNotePage from '@/app/[locale]/dreps/workflow/notes/new/page';
import NewNoteForm from '@/components/organisms/NewNoteForm';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import type { PropsWithChildren, ReactElement } from 'react';

function NoteTestProviders({ children }: PropsWithChildren) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <UnsavedChangesProvider>{children}</UnsavedChangesProvider>
    </NextIntlClientProvider>
  );
}
function renderUi(ui: ReactElement) {
  return render(ui, { wrapper: NoteTestProviders });
}

const state = vi.hoisted(() => ({
  connected: true,
  openModal: vi.fn(),
  target: 'second-profile',
  ownership: 'owner-claimed',
  submit: vi.fn(),
  push: vi.fn(),
  draft: vi.fn((..._args: unknown[]) => vi.fn()),
  requestSignIn: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: state.connected,
    requestSignIn: state.requestSignIn,
    pendingIntent: null,
    takeIntent: () => null,
  }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: state.push }),
  usePathname: () => '/en/dreps/workflow/notes/new',
  useSearchParams: () => new URLSearchParams({ drep: state.target }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    currentLocale: 'en',
    wallet: {
      dRepIdBech32: 'first-profile',
      stakeKey: 'key',
      isDRep: true,
      isConnected: state.connected,
    },
  }),
  useModals: () => ({
    openModal: (...args: unknown[]) => state.openModal(...args),
  }),
  ModalType: { DREP_ERROR: 'drep-error' },
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: vi.fn(),
    addErrorAlert: vi.fn(),
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: state.ownership }),
}));
vi.mock('@/hooks/useAccountFormDraft', () => ({
  useAccountFormDraft: (...args: unknown[]) => state.draft(...args),
}));
vi.mock('@/hooks/usePostNewNoteMutation', () => ({
  usePostNewNoteMutation: () => ({ mutateAsync: state.submit }),
}));
vi.mock('@/lib/cardano/address', () => ({
  addressHexToBech32: () => 'stake-signed-in',
}));
vi.mock('@/components/molecules/BreadCrumbs', () => ({ default: () => null }));
vi.mock('@/components/molecules/ViewDraftsButton', () => ({
  default: () => null,
}));
vi.mock('@/components/molecules/NewNotePostForm', () => ({
  default: ({
    register,
    isDisabled,
  }: {
    register: (name: string) => object;
    isDisabled: boolean;
  }) => (
    <>
      <input aria-label="Title" {...register('postTitle')} />
      <input aria-label="Text" {...register('postText')} />
      <input aria-label="Visibility" {...register('postVisibility')} />
      <button type="submit" disabled={isDisabled}>
        Save note
      </button>
    </>
  ),
}));
beforeEach(() => {
  state.connected = true;
  state.target = 'second-profile';
  state.ownership = 'owner-claimed';
  vi.clearAllMocks();
  state.submit.mockResolvedValue({ noteAdded: 'note-id' });
});
function fill() {
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Useful title' },
  });
  fireEvent.change(screen.getByLabelText('Text'), {
    target: { value: 'A useful note body' },
  });
  fireEvent.change(screen.getByLabelText('Visibility'), {
    target: { value: 'everyone' },
  });
}
test('menu note target owns the device draft but the API derives identity from the session', async () => {
  renderUi(<NewNoteForm />);
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() =>
    expect(state.submit).toHaveBeenCalledWith({
      note: expect.objectContaining({
        idempotencyKey: expect.any(String),
      }),
    }),
  );
  expect(state.submit.mock.calls[0][0].note).not.toHaveProperty('drep');
  expect(state.submit.mock.calls[0][0].note).not.toHaveProperty('stake_addr');
  expect(state.draft).toHaveBeenCalledWith(
    'new-note:second-profile',
    expect.any(Function),
    expect.any(Function),
  );
});
test.each([
  'checking',
  'unavailable',
  'not-owner',
  'owner-unclaimed',
  'visitor',
])(
  'rejects a requested target when ownership is %s, even on programmatic submit',
  async (ownership) => {
    state.ownership = ownership;
    renderUi(<NewNoteForm />);
    fill();
    expect(screen.getByRole('button', { name: 'Save note' })).toBeDisabled();
    await act(async () =>
      fireEvent.submit(
        screen.getByRole('button', { name: 'Save note' }).closest('form')!,
      ),
    );
    expect(state.submit).not.toHaveBeenCalled();
  },
);
test('changing the target remounts the form instead of carrying text into another profile draft', () => {
  const view = renderUi(<NewNoteForm />);
  fill();
  const rerender = () => view.rerender(<NewNoteForm />);
  rerender();
  expect(screen.getByLabelText('Title')).toHaveValue('Useful title');
  state.target = 'another-profile';
  rerender();
  expect(screen.getByLabelText('Title')).toHaveValue('');
});

test('the signed-out note page offers sign-in without opening it on provider renders', () => {
  state.connected = false;
  const view = renderUi(<NewNotePage />);
  view.rerender(<NewNotePage />);
  expect(state.openModal).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in first' }));
  expect(state.requestSignIn).toHaveBeenCalledOnce();
  expect(state.requestSignIn).toHaveBeenCalledWith({ kind: 'write-note' });
});
