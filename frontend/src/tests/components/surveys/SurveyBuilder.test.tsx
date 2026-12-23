import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { SurveyBuilder } from '@/components/surveys/SurveyBuilder';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { findReceipt } from '@/lib/transactions/receipts';
import { readSentSurveyDraft } from '@/lib/sentSurveyDraft';
import { renderUi } from '../ui/helpers';

vi.mock('@/constants/urls', async (original) => ({
  ...(await original<object>()),
  CONFIGURED_NETWORK_ID: 0,
  CONFIGURED_NETWORK: 'preview',
}));

const mocks = vi.hoisted(() => ({
  session: { role: 'keyholder', credential: 'addr_test1fixture' } as {
    role: string;
    credential: string;
  } | null,
  measure: vi.fn(),
  build: vi.fn(),
  sign: vi.fn(),
  push: vi.fn(),
  wallets: vi.fn(),
}));
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useGovernanceSession: () => ({ data: mocks.session }),
}));
vi.mock('@/hooks/useEpochParamsQuery', () => ({
  useEpochParamsQuery: () => ({ epochParams: { gov_action_lifetime: 6 } }),
}));
vi.mock('@/services/requests/surveyBuilder', () => ({
  measureSurvey: mocks.measure,
  buildSurvey: mocks.build,
}));
vi.mock('@/lib/cardano/browserWallets', () => ({
  browserWallets: mocks.wallets,
}));
vi.mock('@/lib/cardano/votingCenterFees', async (original) => ({
  ...(await original<object>()),
  signVotingFees: mocks.sign,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/cardano-governance-surveys/new',
  useRouter: () => ({ push: mocks.push }),
  useParams: () => ({ locale: 'en' }),
}));

const hash = 'ab'.repeat(32);
const owner = 'cd'.repeat(28);
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const field = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name, { exact: true }), {
    target: { value },
  });

function renderBuilder(draftHash?: string) {
  return renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <SurveyBuilder draftHash={draftHash} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.session = { role: 'keyholder', credential: 'addr_test1fixture' };
  mocks.wallets.mockReturnValue([
    [
      'test',
      {
        name: 'Test wallet',
        enable: async () => ({
          getNetworkId: () => CONFIGURED_NETWORK_ID,
          getChangeAddress: () => 'fixture',
          getUtxos: () => ['fixture'],
        }),
      },
    ],
  ]);
});

async function toReview(fits: boolean) {
  mocks.measure.mockImplementation(async (survey) => ({
    size: fits ? 1000 : 17_000,
    max: 16_000,
    external: true,
    externalBytes: 123,
    fits,
    owner,
    feeLovelace: fits ? '200000' : null,
    endEpoch: survey.endEpoch,
  }));
  renderBuilder();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  field('Survey title', 'What should change?');
  click('Next');
  expect(
    await screen.findByRole('heading', { name: 'Who may answer' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Keyholders' }));
  click('Next');
  click('Add a question');
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  field('Prompt', 'Pick one option');
  field('Option 1', 'あ'.repeat(21));
  expect(screen.getByText('63 of 64 bytes on chain')).toBeVisible();
  field('Option 1', 'あ'.repeat(22));
  expect(screen.getByText('66 bytes. Text moves to IPFS.')).toBeVisible();
  field('Option 2', 'Option two');
  click('Next');
  click('Next');
  click('Connect payment wallet');
  click('Test wallet');
  click('Review');
  await waitFor(() => expect(mocks.measure).toHaveBeenCalledOnce());
}

test('requires a verified governance session before showing the editor', () => {
  mocks.session = null;
  renderBuilder();
  expect(
    screen.getByRole('button', { name: 'Sign into one or more roles' }),
  ).toBeVisible();
  expect(screen.queryByLabelText('Survey title')).not.toBeInTheDocument();
});

test('shows external text, shares the review rendering, and prevents oversized builds', async () => {
  await toReview(false);
  expect(
    await screen.findByText(/This survey does not fit in one transaction/),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: '1. Pick one option' }),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Sign and publish' }),
  ).toBeDisabled();
  expect(mocks.build).not.toHaveBeenCalled();
});

test.each(['expired', 'rejected'])(
  'discards a %s transaction before retrying',
  async (status) => {
    mocks.build.mockImplementation(async (survey) => ({
      txHash: hash,
      owner,
      signing: 'wallet',
      endEpoch: survey.endEpoch,
      feeLovelace: '190000',
      size: { external: true, size: 960, max: 16000 },
    }));
    mocks.sign.mockResolvedValue({ status, hash });
    await toReview(true);
    await screen.findByText('0.200000 ADA');
    click('Sign and publish');
    await screen.findByText('0.190000 ADA');
    click('Sign and publish');
    await waitFor(() => expect(mocks.measure).toHaveBeenCalledTimes(2));
    await screen.findByText('0.200000 ADA');
    click('Sign and publish');
    await waitFor(() => expect(mocks.build).toHaveBeenCalledTimes(2));
    expect(mocks.sign).toHaveBeenCalledOnce();
  },
);

test('reviews a changed fee before signing and opens the page once sent', async () => {
  mocks.build.mockImplementation(async (survey) => ({
    txHash: hash,
    owner,
    signing: 'wallet',
    endEpoch: survey.endEpoch,
    feeLovelace: '190000',
    size: { external: true, size: 960, max: 16000 },
  }));
  mocks.sign.mockResolvedValue({ status: 'pending', hash });
  await toReview(true);
  expect(
    screen.queryByRole('radio', { name: /sponsor/i }),
  ).not.toBeInTheDocument();
  const publish = screen.getByRole('button', { name: 'Sign and publish' });
  await waitFor(() => expect(publish).toBeEnabled());
  click('Sign and publish');
  expect(await screen.findByText('0.190000 ADA')).toBeVisible();
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '960');
  expect(mocks.sign).not.toHaveBeenCalled();
  click('Sign and publish');
  await waitFor(() => expect(mocks.push).toHaveBeenCalledOnce());
  expect(mocks.push.mock.calls[0][0]).toBe(`/en/transactions/${hash}`);
  expect(findReceipt(hash)).toMatchObject({
    fees: true,
    subject: { kind: 'survey', title: 'What should change?', questions: 1 },
  });
  expect(mocks.build).toHaveBeenCalledOnce();
  expect(mocks.sign).toHaveBeenCalledOnce();
});

test('a declined signature opens nothing; a refused survey comes back ready to sign', async () => {
  mocks.build.mockImplementation(async (survey) => ({
    txHash: hash,
    owner,
    signing: 'wallet',
    endEpoch: survey.endEpoch,
    feeLovelace: '200000',
    size: { external: true, size: 1000, max: 16000 },
  }));
  mocks.sign.mockResolvedValueOnce({ status: 'declined' });
  await toReview(true);
  await screen.findByText('0.200000 ADA');
  click('Sign and publish');
  await waitFor(() => expect(mocks.sign).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Sign and publish' }),
    ).toBeEnabled(),
  );
  expect(mocks.push).not.toHaveBeenCalled();
  expect(readSentSurveyDraft(hash)).toBeNull();

  mocks.sign.mockResolvedValueOnce({ status: 'submitted', hash });
  click('Sign and publish');
  await waitFor(() => expect(mocks.push).toHaveBeenCalledOnce());
  cleanup();
  renderBuilder(hash);
  expect(
    screen.getByRole('heading', { name: 'What should change?' }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: '1. Pick one option' }),
  ).toBeVisible();
});
