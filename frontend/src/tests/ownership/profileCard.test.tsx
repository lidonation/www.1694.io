import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import 'fake-indexeddb/auto';
import { setDraftOwner } from '@/lib/accountDrafts';
import { saveProfileDraft, loadProfileDraft } from '@/lib/profileDraft';
import { afterEach } from 'vitest';
import { within } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import type { SignInIntent } from '@/auth/sessionState';
vi.mock('@/hooks/useDRepRationaleRate', () => ({
  useDRepRationaleRate: () => ({ kind: 'unavailable' }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: m.push }),
}));
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';

const m = vi.hoisted(() => ({
  state: 'owner-claimed' as ProfileOwnershipState,
  intent: null as SignInIntent | null,
  push: vi.fn(),
  request: vi.fn(),
  claim: vi.fn(),
  claimStatus: vi.fn(() => ({ matches: false, canClaim: false, drepId: '' })),
  setUserInfo: vi.fn(),
  take: vi.fn(),
  delegation: {
    currentDelegation: undefined as { drep_view: string } | undefined,
    isCurrentDelegationError: false,
    isCurrentDelegationLoading: false,
  },
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    requestSignIn: m.request,
    isAuthenticated: true,
    pendingIntent: m.intent,
    takeIntent: m.take,
  }),
}));
vi.mock('@/hooks/useSessionDrepClaim', () => ({
  useSessionDrepClaim: m.claimStatus,
  useCompleteDrepClaim: () => ({ mutate: m.claim, isPending: false }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    state: m.state,
    isOwner: m.state === 'owner-claimed' || m.state === 'owner-unclaimed',
    address: 'addr_current',
    retry: vi.fn(),
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { stakeKey: null, isConnected: true },
    setUserInfo: m.setUserInfo,
  }),
  useModals: () => ({ openModal: vi.fn() }),
  ModalType: { LOGIN: 'login' },
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: vi.fn(),
    addErrorAlert: vi.fn(),
  }),
}));
vi.mock('@/hooks', () => ({ useScreenDimension: () => ({ isMobile: false }) }));
vi.mock('@/hooks/useGetDRepMetadataQuery', () => ({
  useGetDRepMetadataQuery: () => ({ isMetadataLoading: false }),
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => m.delegation,
}));
vi.mock('@/hooks/useGetDRepParticipationQuery', () => ({
  useGetDRepParticipationQuery: () => ({ isParticipationDataLoading: true }),
}));
vi.mock('@/hooks/useDelegateToDRep', () => ({
  useDelegateTodRep: () => ({ delegate: vi.fn() }),
}));
vi.mock('@/lib/indexedDb', () => ({
  deleteItemFromIndexedDB: vi.fn(),
  getItemFromIndexedDB: vi.fn(),
}));
vi.mock('@/components/atoms/DRepAvatarCard', () => ({ default: () => null }));
vi.mock('@/components/atoms/DRepIdHolder', () => ({ default: () => null }));
vi.mock('@/components/atoms/MetadataEditor', () => ({ default: () => null }));
vi.mock('@/components/atoms/SubmitMetadataModal', () => ({
  default: () => null,
}));
vi.mock('@/components/atoms/DRepMetricCard', () => ({
  AnimatedOdometer: () => null,
}));

const drep = {
  view: 'ab'.repeat(28),
  chain_id: 'ab'.repeat(28),
  drep_id: 42,
  type: 'drep',
  active: true,
};
test('claim replaces Delegate on the matching unclaimed profile', () => {
  m.claimStatus.mockReturnValueOnce({
    matches: true,
    canClaim: true,
    drepId: drep.view,
  });
  renderUi(
    <DynamicDRepProfileCard
      drep={{ ...drep, retired: false } as never}
      voterId={drep.view}
    />,
  );
  expect(
    screen.queryByRole('button', { name: 'Delegate' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Claim my profile' }));
  expect(m.claim).toHaveBeenCalledWith(drep.view);
});
test.each([
  'owner-claimed',
  'owner-unclaimed',
  'not-owner',
  'checking',
  'unavailable',
  'visitor',
] as const)('profile card gates every editing entry using %s', (state) => {
  m.state = state;
  renderUi(
    <DynamicDRepProfileCard
      drep={drep as never}
      voterId={drep.view}
      loading={false}
    />,
  );
  expect(screen.getAllByText('Voting power').length).toBeGreaterThan(0);
  const editActions = screen.queryAllByRole('button', {
    name: 'Edit Metadata',
  });
  expect(editActions).toHaveLength(0);
  expect(
    screen.queryByRole('link', { name: 'Write a note' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Claim profile' }) !== null).toBe(
    state === 'owner-unclaimed',
  );
  const editLinks = screen.queryAllByRole('link', { name: /Edit profile/i });
  expect(editLinks.length > 0).toBe(state === 'owner-claimed');
});

test.each(['visitor', 'owner-unclaimed'] as const)(
  'the %s profile action requests sign-in for its exact DRep',
  (state) => {
    m.state = state;
    renderUi(
      <DynamicDRepProfileCard
        drep={drep as never}
        voterId={drep.view}
        loading={false}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: state === 'visitor' ? 'Sign in' : 'Claim profile',
      }),
    );
    expect(m.request).toHaveBeenCalledWith({
      kind: 'claim',
      drepId: drep.view,
    });
  },
);

test.each([
  'owner-claimed',
  'owner-unclaimed',
  'not-owner',
  'checking',
  'unavailable',
  'visitor',
] as const)(
  'script and automatic kinds never offer ownership actions for %s',
  (state) => {
    m.state = state;
    m.intent = null;
    for (const type of ['scripted', 'voting_option']) {
      const v = renderUi(
        <DynamicDRepProfileCard
          drep={{ ...drep, type } as never}
          voterId={drep.view}
          loading={false}
        />,
      );
      expect(
        screen.queryByRole('link', { name: /Claim|Edit profile/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', {
          name: /Edit Metadata|Sign in|Login to update/i,
        }),
      ).not.toBeInTheDocument();
      v.unmount();
    }
  },
);

test('Edit profile selects this DRep and opens the two-step workflow', () => {
  m.state = 'owner-claimed';
  m.intent = null;
  renderUi(
    <DynamicDRepProfileCard
      drep={drep as never}
      voterId={drep.view}
      loading={false}
    />,
  );
  const edit = screen.getByRole('link', { name: 'Edit profile' });
  expect(edit).toHaveAttribute(
    'href',
    `/en/dreps/workflow/profile/update/step1?drep=${drep.view}`,
  );
  fireEvent.click(edit);
  expect(m.setUserInfo).toHaveBeenCalledWith({
    dRepClaimInfo: { dRepIDToClaimBech32: drep.view },
  });
});

test.each(['failed', 'loading'])(
  'does not display Your DRep from stale data during a %s current-delegation lookup',
  (state) => {
    m.state = 'visitor';
    m.intent = null;
    m.delegation = {
      currentDelegation: { drep_view: drep.view },
      isCurrentDelegationError: state === 'failed',
      isCurrentDelegationLoading: state === 'loading',
    };
    renderUi(
      <DynamicDRepProfileCard
        drep={drep as never}
        voterId={drep.view}
        loading={false}
      />,
    );
    expect(screen.queryByText('Your DRep')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delegate' }),
    ).toBeInTheDocument();
    m.delegation = {
      currentDelegation: undefined,
      isCurrentDelegationError: false,
      isCurrentDelegationLoading: false,
    };
  },
);

let draftSeed = 0;
const draftProfile = () => ({
  ...drep,
  view: `drep-draft-${++draftSeed}`,
  metadata: {
    json_metadata: {
      body: { givenName: 'Published name', objectives: 'Published objectives' },
    },
  },
});
const save = (id: string) =>
  saveProfileDraft(
    { stakeAddress: 'stakeA', network: 1, drepId: id },
    { values: { givenName: 'SECRET DRAFT' }, baseHash: null },
  );
afterEach(() => {
  localStorage.removeItem('isUpdating');
  setDraftOwner(null, 1);
  vi.restoreAllMocks();
});

test.each(['owner-claimed', 'owner-unclaimed'] as const)(
  'a matched %s sees dated draft notice, but the profile renders published values only',
  async (state) => {
    m.state = state;
    m.intent = null;
    setDraftOwner('stakeA', 1);
    const record = draftProfile();
    await save(record.view);
    renderUi(
      <DynamicDRepProfileCard
        drep={record as never}
        voterId={record.view}
        loading={false}
      />,
    );
    expect(
      await screen.findByText(/You have an unpublished draft, saved/),
    ).toBeInTheDocument();
    expect(screen.getByText('Published objectives')).toBeInTheDocument();
    expect(screen.queryByText('SECRET DRAFT')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Continue editing' }),
    ).toHaveAttribute(
      'href',
      state === 'owner-claimed'
        ? `/en/dreps/workflow/profile/update/step1?drep=${record.view}`
        : `/en/dreps/workflow/profile/new?drep=${record.view}`,
    );
  },
);

test.each([
  'other DRep',
  'other account',
  'other network',
  'visitor',
  'checking',
  'unavailable',
  'not-owner',
  'scripted',
  'automatic',
])('a saved draft is not announced to %s', async (kind) => {
  m.state = 'owner-claimed';
  m.intent = null;
  setDraftOwner('stakeA', 1);
  const record = draftProfile();
  await save(record.view);
  if (kind === 'other DRep') record.view += '-other';
  if (kind === 'other account') setDraftOwner('stakeB', 1);
  if (kind === 'other network') setDraftOwner('stakeA', 0);
  if (['visitor', 'checking', 'unavailable', 'not-owner'].includes(kind))
    m.state = kind as ProfileOwnershipState;
  if (kind === 'visitor') {
    setDraftOwner(null, 1);
    localStorage.setItem('isUpdating', 'true');
  }
  let type = 'drep';
  if (kind === 'scripted') type = 'scripted';
  if (kind === 'automatic') type = 'voting_option';
  renderUi(
    <DynamicDRepProfileCard
      drep={{ ...record, type } as never}
      voterId={record.view}
      loading={false}
    />,
  );
  if (kind !== 'automatic')
    await waitFor(() =>
      expect(screen.getByText('Published objectives')).toBeInTheDocument(),
    );
  expect(
    screen.queryByText(/You have an unpublished draft/),
  ).not.toBeInTheDocument();
  expect(screen.queryByText('SECRET DRAFT')).not.toBeInTheDocument();
});

test('discard confirms first, Cancel keeps the draft, and confirmation removes only this draft', async () => {
  m.state = 'owner-claimed';
  m.intent = null;
  setDraftOwner('stakeA', 1);
  const record = draftProfile();
  await save(record.view);
  await save(record.view + '-other');
  renderUi(
    <DynamicDRepProfileCard
      drep={record as never}
      voterId={record.view}
      loading={false}
    />,
  );
  const discard = await screen.findByRole('button', { name: 'Discard draft' });
  await createAgent().act({
    steps: [{ ref: 'Discard draft', action: 'press' }],
  });
  let dialog = await screen.findByRole('dialog', {
    name: 'Discard this draft?',
  });
  expect(
    within(dialog).getByText(/does not change the published profile/),
  ).toBeInTheDocument();
  await expectNoAxeViolations(dialog);
  expect(
    await loadProfileDraft({
      stakeAddress: 'stakeA',
      network: 1,
      drepId: record.view,
    }),
  ).not.toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep draft' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  fireEvent.click(discard);
  dialog = await screen.findByRole('dialog', { name: 'Discard this draft?' });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Discard draft' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByText(/You have an unpublished draft/),
    ).not.toBeInTheDocument(),
  );
  expect(
    await loadProfileDraft({
      stakeAddress: 'stakeA',
      network: 1,
      drepId: record.view,
    }),
  ).toBeNull();
  expect(
    await loadProfileDraft({
      stakeAddress: 'stakeA',
      network: 1,
      drepId: record.view + '-other',
    }),
  ).not.toBeNull();
  expect(screen.getByText('Published objectives')).toBeInTheDocument();
});

test('discard failure keeps the draft and offers retry without touching published content', async () => {
  m.state = 'owner-claimed';
  m.intent = null;
  setDraftOwner('stakeA', 1);
  const record = draftProfile();
  await save(record.view);
  renderUi(
    <DynamicDRepProfileCard
      drep={record as never}
      voterId={record.view}
      loading={false}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Discard draft' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Discard this draft?',
  });
  const deletion = vi
    .spyOn(IDBObjectStore.prototype, 'delete')
    .mockImplementationOnce(() => {
      throw new Error('Storage unavailable');
    });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Discard draft' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The draft could not be discarded. Try again.',
  );
  expect(screen.getByText(/You have an unpublished draft/)).toBeInTheDocument();
  deletion.mockRestore();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Discard draft' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByText(/You have an unpublished draft/),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByText('Published objectives')).toBeInTheDocument();
});

test('losing ownership while discard is open removes both notice and confirmation', async () => {
  m.state = 'owner-claimed';
  m.intent = null;
  setDraftOwner('stakeA', 1);
  const record = draftProfile();
  await save(record.view);
  const page = () => (
    <DynamicDRepProfileCard
      drep={record as never}
      voterId={record.view}
      loading={false}
    />
  );
  const view = renderUi(page());
  fireEvent.click(await screen.findByRole('button', { name: 'Discard draft' }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  m.state = 'checking';
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      {page()}
    </NextIntlClientProvider>,
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.queryByText(/You have an unpublished draft/),
  ).not.toBeInTheDocument();
  expect(
    await loadProfileDraft({
      stakeAddress: 'stakeA',
      network: 1,
      drepId: record.view,
    }),
  ).not.toBeNull();
});
