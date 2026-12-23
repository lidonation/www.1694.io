import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import ProfileHostingPage from '@/components/profile/ProfileHostingPage';
import { reviewDocument } from '@/lib/profileReview';
import { withProfileImage } from '@/lib/profileMetadataMerge';
import type { ProfileDraft } from '@/lib/profileDraft';

const s = vi.hoisted(() => ({
  draft: null as ProfileDraft | null,
  owner: { stakeAddress: 'stakeA', network: 0 } as {
    stakeAddress: string;
    network: number;
  } | null,
  published: {
    hash: 'base',
    json_metadata: {
      body: { givenName: 'Published' },
      extension: { kept: true },
    },
  },
  image: vi.fn(),
  upload: vi.fn(),
  check: vi.fn(),
  build: vi.fn(),
  sign: vi.fn(),
  retire: vi.fn(),
  push: vi.fn(),
  walletDrep: 'drep1owner' as string | null,
  claimed: [] as { claimedDRepBech32: string }[],
  verified: true,
  session: null as { role: string; credential: string } | null,
  post: vi.fn(),
  get: vi.fn(),
}));
vi.mock('@/auth/governanceSession', () => ({
  getGovernanceSession: async () => {
    if (!s.session) throw new Error('no session');
    return s.session;
  },
  getRoleWallet: () => undefined,
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { post: s.post, get: s.get },
}));
vi.mock('@/services/requests/getEpochParams', () => ({
  default: async () => ({}),
}));
vi.mock('@/services/requests/verifyOwnership', () => ({
  verifyOwnership: async () => ({ result: s.verified }),
}));
vi.mock('@/services/requests/getSessionClaimedProfiles', () => ({
  getSessionClaimedProfiles: async () => s.claimed,
}));
vi.mock('@/lib/profileRoute', () => ({ profileLookupId: (id: string) => id }));
vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK_ID: 0,
  CONFIGURED_NETWORK: 'preview',
  CONFIGURED_NETWORK_NAME: 'Preview',
  urls: { publicIpfsGateway: 'https://ipfs.2lovelaces.com/cid/' },
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: true, requestSignIn: vi.fn() }),
}));
vi.mock('@/auth/sessionState', () => ({ sessionGeneration: () => 1 }));
vi.mock('@/lib/accountDrafts', () => ({ draftOwner: () => s.owner }));
vi.mock('@/lib/profileDraft', () => ({
  profileDraftSnapshot: () => ({ draft: s.draft }),
}));
vi.mock('@/hooks/useProfileDraft', () => ({
  useProfileDraft: () => ({ draft: s.draft, ready: true, retire: s.retire }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    activeWallet: 'cardano_signer',
    wallet: { addressBech32: 'addr_test1owner', dRepIdBech32: s.walletDrep },
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32: 'drep1owner',
        isCurrentOwnerOfDRepToClaim: true,
      },
    },
    buildDRepUpdateCert: s.build,
    signAndSubmitTransaction: s.sign,
  }),
}));
vi.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: async () => ({ metadata: s.published }),
}));
vi.mock('@/services/requests/postAttachmentToIPFS', () => ({
  postAddAttachmentToIPFS: s.image,
}));
vi.mock('@/services/requests/postPreparedProfileMetadata', () => ({
  postPreparedProfileMetadata: s.upload,
}));
vi.mock('@/services/requests/postMetadata', () => ({ postMetadata: s.check }));
vi.mock('@/lib/profileLimits', async (original) => ({
  ...(await original<typeof import('@/lib/profileLimits')>()),
  getProfileLimits: async () => ({
    ...(await import('../fixtures/profileLimits')).PROFILE_LIMITS,
  }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: s.push, replace: s.push }),
}));
const mount = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ProfileHostingPage />
    </NextIntlClientProvider>,
  );
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (
        _: string,
        __: unknown,
        callback: (lock: object) => unknown,
      ) => callback({}),
    },
  });
  s.owner = { stakeAddress: 'stakeA', network: 0 };
  s.walletDrep = 'drep1owner';
  s.claimed = [];
  s.verified = true;
  s.session = null;
  s.published = {
    hash: 'base',
    json_metadata: {
      body: { givenName: 'Published' },
      extension: { kept: true },
    },
  };
  s.draft = {
    values: { givenName: 'Draft', objectives: 'Governance' },
    sourceDocument: { body: { givenName: 'Draft' }, extension: { kept: true } },
    baseHash: 'base',
    savedAt: 1,
  };
  s.image.mockResolvedValue({ ipfs_hash: 'bafyPicture' });
  s.upload.mockResolvedValue('https://ipfs.example/ipfs/bafyMetadata');
  s.check.mockResolvedValue({ valid: true });
  s.build.mockResolvedValue('certificate');
  s.sign.mockResolvedValue({});
});
test('hosting prepares exactly the reviewed document, including unknown envelope values', async () => {
  const reviewed = reviewDocument(s.draft!, s.published.json_metadata);
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() => expect(s.upload).toHaveBeenCalledOnce());
  expect(s.upload).toHaveBeenCalledWith(JSON.stringify(reviewed));
  expect(s.image).not.toHaveBeenCalled();
  expect(s.build).not.toHaveBeenCalled();
  expect(s.sign).not.toHaveBeenCalled();
});
test('a new picture changes only the reviewed picture and its context terms, without replacing the draft', async () => {
  const image = new File(['picture'], 'me.png', { type: 'image/png' });
  s.draft = { ...s.draft!, image };
  const stored = s.draft;
  const reviewed = reviewDocument(stored, s.published.json_metadata);
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() => expect(s.upload).toHaveBeenCalledOnce());
  const actual = JSON.parse(s.upload.mock.calls[0][0]);
  expect(actual).toEqual(withProfileImage(reviewed, actual.body.image));
  expect(actual.body.image).toMatchObject({
    '@type': 'ImageObject',
    contentUrl: 'https://ipfs.2lovelaces.com/cid/bafyPicture',
  });
  expect(actual.body.image.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(s.draft).toBe(stored);
  expect(s.sign).not.toHaveBeenCalled();
});
test('changing a draft during picture upload discards its stale result', async () => {
  s.draft = {
    ...s.draft!,
    image: new File(['picture'], 'me.png', { type: 'image/png' }),
  };
  let finish!: (v: unknown) => void;
  s.image.mockImplementationOnce(() => new Promise((r) => (finish = r)));
  const ui = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() => expect(s.image).toHaveBeenCalledOnce());
  s.draft = { ...s.draft!, values: { givenName: 'Newer' } };
  ui.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ProfileHostingPage />
    </NextIntlClientProvider>,
  );
  finish({ ipfs_hash: 'oldPicture' });
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Upload metadata' }),
    ).toBeEnabled(),
  );
  expect(s.upload).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Continue to signing' }),
  ).toBeDisabled();
});
test('a changed published base prevents any image upload', async () => {
  s.draft = {
    ...s.draft!,
    image: new File(['picture'], 'me.png', { type: 'image/png' }),
  };
  s.published.hash = 'new-base';
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  expect(
    await screen.findByText(messages.profileHosting.states['file-error']),
  ).toBeVisible();
  expect(s.image).not.toHaveBeenCalled();
  expect(s.upload).not.toHaveBeenCalled();
});
test('Continue opens the shared signing flow directly and retains login-file options', async () => {
  await readyToSign();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(s.sign).toHaveBeenCalledOnce());
  expect(s.build).toHaveBeenCalledWith(
    'drep1owner',
    'https://ipfs.example/ipfs/bafyMetadata',
    expect.stringMatching(/^[a-f0-9]{64}$/),
  );
  expect(s.sign).toHaveBeenCalledWith(
    'submitMetadataTxn',
    'certificate',
    expect.objectContaining({
      disableSigning: true,
      disableDownload: false,
      deriveUtxosFrom: 'addr_test1owner',
      review: expect.objectContaining({
        expectedStakeAddress: 'stakeA',
        beforeSubmit: expect.any(Function),
      }),
    }),
  );
});
test('a DRep signed in with Cardano Signer signs the update in the shared role signer', async () => {
  s.session = { role: 'drep', credential: 'drep1owner' };
  const tx = {
    txHash: 'a'.repeat(64),
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    feeLovelace: '180000',
    walletRequired: false,
    offlinePaymentAvailable: false,
    votes: [],
    state: 'awaiting_signature',
    file: {
      name: 'vote-aaaaaaaa.json',
      envelope: { type: 'Tx ConwayEra', description: '', cborHex: '84a0' },
    },
    commands: {
      sign: `cardano-signer sign --data-hex ${'a'.repeat(64)} --secret-key drep.skey --json`,
      txid: 'cardano-cli conway transaction txid --tx-file vote-aaaaaaaa.json',
      witness: 'cardano-cli conway transaction witness',
    },
  };
  s.post.mockResolvedValue({ data: { batchId: 'b1', transactions: [tx] } });
  await readyToSign();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  expect(
    await screen.findByRole('heading', { name: 'Sign your profile update' }),
  ).toBeInTheDocument();
  expect(s.post).toHaveBeenCalledWith(
    '/voting-center/role-votes/drep-update',
    {
      credential: 'drep1owner',
      fee: { mode: 'sponsored' },
      anchor: {
        url: 'https://ipfs.example/ipfs/bafyMetadata',
        hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      },
    },
    expect.anything(),
  );
  expect(
    await screen.findByText(tx.commands.sign, { exact: false }),
  ).toBeInTheDocument();
  expect(s.build).not.toHaveBeenCalled();
  expect(s.sign).not.toHaveBeenCalled();
});
test('a refused sponsorship asks for a payment address before building again', async () => {
  s.session = { role: 'drep', credential: 'drep1owner' };
  s.post.mockRejectedValueOnce({
    response: { data: { code: 'sponsorship_limit_reached' } },
  });
  s.post.mockReturnValue(new Promise(() => {}));
  await readyToSign();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  fireEvent.change(await screen.findByLabelText('Payment address'), {
    target: { value: ' ADDR_TEST1PAYER ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Use this address' }));
  await waitFor(() => expect(s.post).toHaveBeenCalledTimes(2));
  expect(s.post.mock.calls[1][1]).toMatchObject({
    fee: { mode: 'self-pay', offlineAddress: 'addr_test1payer' },
  });
});
test('without a draft there is no prepared file or upload action', () => {
  s.draft = null;
  mount();
  expect(screen.getByRole('status')).toHaveTextContent('No changes to publish');
  expect(screen.queryByRole('button', { name: 'Upload metadata' })).toBeNull();
});

test('a different network cannot start hosting', () => {
  s.owner = { stakeAddress: 'stakeA', network: 1 };
  mount();
  expect(
    screen.getByRole('heading', { name: 'Switch to the correct network' }),
  ).toBeVisible();
  expect(s.upload).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Upload metadata' })).toBeNull();
});

async function readyToSign() {
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).toBeEnabled(),
  );
}
test('decline records no hash, keeps the draft and returns to the receipt', async () => {
  s.sign.mockResolvedValueOnce({ status: 'declined' });
  await readyToSign();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await waitFor(() =>
    expect(s.push).toHaveBeenCalledWith('/en/dreps/workflow/profile/success'),
  );
  const op = JSON.parse(
    localStorage.getItem('profile-operation:1:0:stakeA:drep1owner')!,
  );
  expect(op.state).toBe('declined');
  expect(op.txHash).toBeUndefined();
  expect(s.retire).not.toHaveBeenCalled();
  expect(s.draft).not.toBeNull();
});
test('two presses build one transaction; persistence precedes sending and never retires a submitted draft', async () => {
  let finish!: () => void;
  s.sign.mockImplementationOnce(async (_type, _cert, options) => {
    await options.review.beforeSubmit('a'.repeat(64));
    options.review.onSubmitting('a'.repeat(64));
    await new Promise<void>((r) => {
      finish = r;
    });
    return { status: 'submitted', hash: 'a'.repeat(64) };
  });
  await readyToSign();
  const button = screen.getByRole('button', { name: 'Continue to signing' });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(s.build).toHaveBeenCalledOnce();
  expect(s.sign).toHaveBeenCalledOnce();
  const op = JSON.parse(
    localStorage.getItem('profile-operation:1:0:stakeA:drep1owner')!,
  );
  expect(op).toMatchObject({
    state: 'submitted',
    txHash: 'a'.repeat(64),
    draftSavedAt: 1,
  });
  expect(s.retire).not.toHaveBeenCalled();
  finish();
  await waitFor(() =>
    expect(s.push).toHaveBeenCalledWith(`/en/transactions/${'a'.repeat(64)}`),
  );
});
test('a send refused after the receipt checkpoint becomes a verified rejection, not an unresolved receipt', async () => {
  s.sign.mockImplementationOnce(async (_type, _cert, options) => {
    await options.review.beforeSubmit('a'.repeat(64));
    options.review.onSubmitting('a'.repeat(64));
    return { status: 'failed', reason: 'Refused' };
  });
  await readyToSign();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await waitFor(() =>
    expect(s.push).toHaveBeenCalledWith('/en/dreps/workflow/profile/success'),
  );
  const op = JSON.parse(
    localStorage.getItem('profile-operation:1:0:stakeA:drep1owner')!,
  );
  expect(op).toMatchObject({ state: 'rejected', txHash: 'a'.repeat(64) });
  expect(s.retire).not.toHaveBeenCalled();
});

test('a profile claimed by the signed-in stake signs without a wallet DRep key', async () => {
  s.walletDrep = null;
  s.verified = false;
  s.claimed = [{ claimedDRepBech32: 'drep1owner' }];
  await readyToSign();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await waitFor(() => expect(s.sign).toHaveBeenCalledOnce());
});
test('neither claimed nor verified is blocked before any transaction is built', async () => {
  s.walletDrep = null;
  s.verified = false;
  await readyToSign();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await waitFor(() =>
    expect(s.push).toHaveBeenCalledWith('/en/dreps/workflow/profile/success'),
  );
  expect(s.build).not.toHaveBeenCalled();
  expect(s.sign).not.toHaveBeenCalled();
  const op = JSON.parse(
    localStorage.getItem('profile-operation:1:0:stakeA:drep1owner')!,
  );
  expect(op.state).toBe('blocked');
});
test('returning after hosting restores the hosted file without offering upload again', async () => {
  const first = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).toBeEnabled(),
  );
  first.unmount();
  mount();
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).toBeEnabled(),
  );
  expect(screen.queryByRole('button', { name: 'Upload metadata' })).toBeNull();
  expect(
    screen.getByText('https://ipfs.example/ipfs/bafyMetadata'),
  ).toBeVisible();
  expect(s.upload).toHaveBeenCalledOnce();
});
test('re-saving an unchanged draft reuses the earlier upload', async () => {
  const first = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).toBeEnabled(),
  );
  first.unmount();
  s.draft = { ...s.draft!, savedAt: 2 };
  mount();
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).toBeEnabled(),
  );
  expect(s.upload).toHaveBeenCalledOnce();
});
test('a changed draft offers upload again', async () => {
  const first = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).toBeEnabled(),
  );
  first.unmount();
  s.draft = {
    ...s.draft!,
    savedAt: 2,
    values: { ...s.draft!.values, givenName: 'Changed name' },
  };
  mount();
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Upload metadata' }),
    ).toBeEnabled(),
  );
  expect(
    screen.getByRole('button', { name: 'Continue to signing' }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() => expect(s.upload).toHaveBeenCalledTimes(2));
});
