import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { StrictMode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { GlobalProvider, useWallet } from '@/context/globalContext';
import { useStartProfileEdit } from '@/hooks/useStartProfileEdit';
import UpdateProfile from '@/components/organisms/UpdateProfile';
import { renderUi } from '../components/ui/helpers';

const state = vi.hoisted(() => ({
  pathname: '/en',
  account: {
    stakeKeyBech32: 'stake-account-A',
    dRepInfo: { dRepIdBech32: 'profile-A', isDRep: true },
  },
  fetch: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    accountInfo: state.account,
  }),
}));
vi.mock('@/hooks/useAccountDraftKey', () => ({
  useAccountDraftKey: () => (suffix: string) =>
    `${state.account.stakeKeyBech32}:${suffix}`,
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({
    claimedProfiles: undefined,
    isClaimedProfilesLoading: false,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: vi.fn(),
    addErrorAlert: vi.fn(),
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
vi.mock('@/services/requests/getDRepRegStatus', () => ({
  getDRepRegStatus: async () => ({ registered: true }),
}));
vi.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: (id: string) => state.fetch(id),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => state.pathname,
}));
vi.mock('@/components/organisms/NewProfile', () => ({ PREDEFINED_KEYS: [] }));
vi.mock('@/components/molecules/UpdateProfileForm', () => ({
  default: ({ register }: { register: (id: string) => object }) => (
    <>
      <input aria-label="Profile name" {...register('profileName')} />
      <input aria-label="Profile bio" {...register('profileBio')} />
    </>
  ),
}));
vi.mock('@/lib', async (original) => ({
  ...(await original<typeof import('@/lib')>()),
  compareDRepIDs: (a: string, b: string) => a === b,
}));

function Harness() {
  const { user } = useWallet();
  const a = useStartProfileEdit('profile-A');
  const b = useStartProfileEdit('profile-B');
  return (
    <>
      <button
        onClick={() => {
          a();
          state.pathname = '/en/dreps/workflow/profile/update/step1';
        }}
      >
        Edit A
      </button>
      <button
        onClick={() => {
          b();
          state.pathname = '/en/dreps/workflow/profile/update/step1';
        }}
      >
        Edit B
      </button>
      <output data-testid="claim">{JSON.stringify(user.dRepClaimInfo)}</output>
      {state.pathname.includes('/update/') && <UpdateProfile />}
    </>
  );
}
function record(id: string) {
  return {
    metadata: {
      hash: `hash-${id}`,
      json_metadata: {
        body: {
          givenName: id === 'profile-A' ? 'Alice' : 'Bob',
          ...(id === 'profile-A'
            ? {
                bio: 'Only A',
                image: { contentUrl: 'a.png' },
                custom: 'Only A',
              }
            : {}),
        },
      },
    },
  };
}
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.pathname = '/en';
  state.account = {
    stakeKeyBech32: 'stake-account-A',
    dRepInfo: { dRepIdBech32: 'profile-A', isDRep: true },
  };
  vi.clearAllMocks();
  state.fetch.mockReset().mockImplementation(async (id) => record(id));
});
function view() {
  return renderUi(
    <GlobalProvider>
      <Harness />
    </GlobalProvider>,
  );
}

test('editing A then B on the same update page replaces metadata and the actual form', async () => {
  view();
  fireEvent.click(screen.getByRole('button', { name: 'Edit A' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Alice'),
  );
  fireEvent.change(screen.getByLabelText('Profile name'), {
    target: { value: 'Alice draft' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Edit B' }));
  expect(screen.queryByDisplayValue('Alice draft')).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Bob'),
  );
  expect(screen.getByLabelText('Profile bio')).toHaveValue('');
  expect(screen.getByTestId('claim')).not.toHaveTextContent('Only A');
  expect(screen.getByTestId('claim')).not.toHaveTextContent('a.png');
  expect(state.fetch).toHaveBeenCalledWith('profile-B');
  fireEvent.click(screen.getByRole('button', { name: 'Edit A' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Alice draft'),
  );
});

test('a slow response for A cannot overwrite the newer B edit', async () => {
  const a = deferred(),
    b = deferred();
  state.fetch.mockImplementation((id) =>
    id === 'profile-A' ? a.promise : b.promise,
  );
  view();
  fireEvent.click(screen.getByRole('button', { name: 'Edit A' }));
  await waitFor(() => expect(state.fetch).toHaveBeenCalledWith('profile-A'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit B' }));
  await waitFor(() => expect(state.fetch).toHaveBeenCalledWith('profile-B'));
  await act(async () => b.resolve(record('profile-B')));
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Bob'),
  );
  await act(async () => a.resolve(record('profile-A')));
  expect(screen.getByLabelText('Profile name')).toHaveValue('Bob');
  expect(screen.getByTestId('claim')).not.toHaveTextContent('Only A');
});

test('a failed B load never restores A and can be retried', async () => {
  view();
  fireEvent.click(screen.getByRole('button', { name: 'Edit A' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Alice'),
  );
  state.fetch.mockRejectedValueOnce(new Error('Unavailable'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit B' }));
  await screen.findByText('We could not load this profile. Try again.');
  expect(screen.queryByLabelText('Profile name')).not.toBeInTheDocument();
  await act(async () => {
    const result = await createAgent().act({
      steps: [{ ref: 'Try again', action: 'press' }],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Bob'),
  );
});

test('an old account response cannot seed the next account editor', async () => {
  const old = deferred();
  state.fetch.mockImplementationOnce(() => old.promise);
  const rendered = view();
  fireEvent.click(screen.getByRole('button', { name: 'Edit A' }));
  await waitFor(() => expect(state.fetch).toHaveBeenCalledWith('profile-A'));
  state.account = {
    stakeKeyBech32: 'stake-account-B',
    dRepInfo: { dRepIdBech32: 'profile-B', isDRep: true },
  };
  rendered.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <GlobalProvider>
        <Harness />
      </GlobalProvider>
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit B' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Bob'),
  );
  await act(async () => old.resolve(record('profile-A')));
  expect(screen.getByLabelText('Profile name')).toHaveValue('Bob');
});

test('a restored target initializes in StrictMode instead of being skipped by an old latch', async () => {
  state.pathname = '/en/dreps/workflow/profile/update/step1';
  localStorage.setItem(
    'stake-account-A:drep_id_claim_data',
    JSON.stringify('profile-A'),
  );
  localStorage.setItem('stake-account-A:isUpdating', JSON.stringify(true));
  renderUi(
    <StrictMode>
      <GlobalProvider>
        <Harness />
      </GlobalProvider>
    </StrictMode>,
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Alice'),
  );
});

test('an owner arriving from the claim flow loads the selected profile without a legacy isUpdating flag', async () => {
  state.pathname = '/en/dreps/workflow/profile/update/step1';
  localStorage.setItem(
    'stake-account-A:profile-context',
    JSON.stringify({ dRepClaimInfo: { dRepIDToClaimBech32: 'profile-A' } }),
  );
  view();
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Alice'),
  );
});

test('a native update URL falls back to the signed-in wallet DRep, never an empty target', async () => {
  state.pathname = '/en/dreps/workflow/profile/update/step1';
  view();
  await waitFor(() =>
    expect(screen.getByLabelText('Profile name')).toHaveValue('Alice'),
  );
  expect(state.fetch).toHaveBeenCalledWith('profile-A');
});
test('an update URL without any DRep shows a selection instruction, not an endless spinner', async () => {
  state.pathname = '/en/dreps/workflow/profile/update/step1';
  state.account = {
    stakeKeyBech32: 'stake-account-A',
    dRepInfo: { dRepIdBech32: '', isDRep: false },
  };
  view();
  expect(
    screen.getByText('Choose a profile from your account menu to edit.'),
  ).toBeVisible();
  expect(state.fetch).not.toHaveBeenCalled();
});
