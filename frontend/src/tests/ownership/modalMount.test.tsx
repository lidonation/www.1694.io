import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { GlobalProvider, ModalType, useModals } from '@/context/globalContext';
import { renderUi } from '../components/ui/helpers';

const legacyDialogs = vi.hoisted(() => ({
  action: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock('@/components/organisms/ActionModal', () => {
  legacyDialogs.action();
  return {
    ActionModal: ({
      title,
      handleClose,
    }: {
      title: string;
      handleClose: () => void;
    }) => <button onClick={handleClose}>{title}</button>,
  };
});
vi.mock('@/components/atoms/TxnModal', () => {
  legacyDialogs.transaction();
  return { default: () => null };
});

vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    isAuthenticating: false,
    accountInfo: null,
  }),
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({
    claimedProfiles: undefined,
    isClaimedProfilesLoading: false,
  }),
}));
vi.mock('@/lib/indexedDb', () => ({ getItemFromIndexedDB: vi.fn() }));
vi.mock('@/hooks/useOAuth', () => ({
  useOAuth: () => ({ oAuthProviders: [] }),
}));
vi.mock('@/hooks/useTransactionHandler', () => ({
  useTransactionHandler: () => ({ handleTransaction: vi.fn() }),
}));
vi.mock('@/services/requests/getEpochParams', () => ({
  default: async () => ({ epoch: 1 }),
}));
vi.mock('@/services/requests/getFIrstEpoch', () => ({
  default: async () => ({ no: 0 }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/dreps/workflow/notes/new',
}));

function NoteEditor() {
  const { openModal } = useModals();
  return (
    <>
      <textarea aria-label="Note draft" defaultValue="Keep my draft" />
      <button onClick={() => openModal(ModalType.DREP_ERROR)}>Publish</button>
    </>
  );
}

test.each(['Continue', 'Cancel', 'Close'])(
  'DREP_ERROR is mounted globally; %s leaves the draft intact',
  async (action) => {
    renderUi(
      <GlobalProvider>
        <NoteEditor />
      </GlobalProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(
      await screen.findByRole('dialog', {
        name: 'This wallet is not registered as a DRep',
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: action }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('textbox', { name: 'Note draft' })).toHaveValue(
      'Keep my draft',
    );
  },
);

function LegacyAction() {
  const { openModal } = useModals();
  return (
    <button
      onClick={() =>
        openModal(ModalType.ACTION, {
          title: 'Deferred action',
          severity: 'info',
          children: 'Details',
          actionButtons: [],
          handleClose: () => {},
        })
      }
    >
      Open action
    </button>
  );
}

test('closed legacy dialogs are not initialized at startup, and action intent loads the dialog', async () => {
  renderUi(
    <GlobalProvider>
      <LegacyAction />
    </GlobalProvider>,
  );
  expect(legacyDialogs.action).not.toHaveBeenCalled();
  expect(legacyDialogs.transaction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Open action' }));
  const action = await screen.findByRole('button', { name: 'Deferred action' });
  expect(legacyDialogs.action).toHaveBeenCalledTimes(1);
  fireEvent.click(action);
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Deferred action' }),
    ).not.toBeInTheDocument(),
  );
});
