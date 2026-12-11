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
  selectedProfile: 'selected-profile',
  ownershipTarget: vi.fn(),
  ownership: 'owner-claimed',
  submit: vi.fn(),
  push: vi.fn(),
  draft: vi.fn((..._args: unknown[]) => ({
    ready: true,
    state: 'none',
    restoredAt: null,
    clear: async () => true,
    discard: async () => {},
    leaveDetails: () => ({ edit: false, saved: true, copy: () => '' }),
  })),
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
vi.mock('@/context/accountMenuContext', () => ({
  useAccountMenu: () => ({ profileId: state.selectedProfile }),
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
  useProfileOwnership: (target: string) => {
    state.ownershipTarget(target);
    return { state: state.ownership };
  },
}));
vi.mock('@/hooks/useNoteDraft', () => ({
  useNoteDraft: (...args: unknown[]) => state.draft(...args),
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
beforeEach(() => {
  state.connected = true;
  state.target = 'second-profile';
  state.selectedProfile = 'selected-profile';
  state.ownership = 'owner-claimed';
  vi.clearAllMocks();
  state.submit.mockResolvedValue({ noteAdded: 73 });
});
function fill() {
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Useful title' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), {
    target: { value: 'A useful note body' },
  });
}
test('menu note target owns the device draft but the API derives identity from the session', async () => {
  renderUi(<NewNoteForm />);
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Publish note' }));
  await waitFor(() =>
    expect(state.submit).toHaveBeenCalledWith({
      note: expect.objectContaining({
        idempotencyKey: expect.any(String),
        profile: 'second-profile',
      }),
    }),
  );
  expect(state.submit.mock.calls[0][0].note).not.toHaveProperty('drep');
  expect(state.submit.mock.calls[0][0].note).not.toHaveProperty('stake_addr');
  expect(state.draft).toHaveBeenCalledWith(
    expect.objectContaining({
      drepId: 'second-profile',
      form: expect.any(Object),
    }),
  );
});
test('without a requested target uses the profile selected in the account menu', () => {
  state.target = '';
  renderUi(<NewNoteForm />);
  expect(state.ownershipTarget).toHaveBeenLastCalledWith('selected-profile');
  expect(state.draft).toHaveBeenCalledWith(
    expect.objectContaining({ drepId: 'selected-profile' }),
  );
});

test('an explicit target takes precedence over the account menu selection', () => {
  renderUi(<NewNoteForm />);
  expect(state.ownershipTarget).toHaveBeenLastCalledWith('second-profile');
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
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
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

test('claiming from the note guard opens sign-in for the requested DRep', () => {
  state.ownership = 'owner-unclaimed';
  renderUi(<NewNoteForm />);
  fireEvent.click(screen.getByRole('button', { name: 'Claim a DRep profile' }));
  expect(state.requestSignIn).toHaveBeenCalledWith({
    kind: 'claim',
    drepId: 'second-profile',
  });
});

test('the signed-out note page offers sign-in without opening it on provider renders', () => {
  state.connected = false;
  const view = renderUi(<NewNotePage />);
  view.rerender(<NewNotePage />);
  expect(state.openModal).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(state.requestSignIn).toHaveBeenCalledOnce();
  expect(state.requestSignIn).toHaveBeenCalledWith({ kind: 'write-note' });
});
