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
}));
vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK_ID: 0,
  CONFIGURED_NETWORK_NAME: 'Preview',
  urls: { ipfsGateway: 'https://ipfs.example' },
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
    wallet: { addressBech32: 'addr_test1owner' },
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
  useRouter: () => ({ push: s.push }),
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
  s.owner = { stakeAddress: 'stakeA', network: 0 };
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
    contentUrl: 'https://ipfs.example/ipfs/bafyPicture',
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
test('Continue hands off without signing; explicit signing retains login-file options', async () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Upload metadata' }));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Preview');
  expect(s.sign).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Open signing options' }));
  await waitFor(() => expect(s.sign).toHaveBeenCalledOnce());
  expect(s.build).toHaveBeenCalledWith(
    'drep1owner',
    'https://ipfs.example/ipfs/bafyMetadata',
    expect.stringMatching(/^[a-f0-9]{64}$/),
  );
  expect(s.sign).toHaveBeenCalledWith('submitMetadataTxn', 'certificate', {
    disableSigning: true,
    disableDownload: false,
    deriveUtxosFrom: 'addr_test1owner',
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
