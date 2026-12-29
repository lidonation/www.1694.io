import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DrepBatch } from '@/components/votingCenter/DrepBatch';
import { findReceipt } from '@/lib/transactions/receipts';
import { DrepVoteDialog } from '@/components/votingCenter/DrepVoteDialog';
import { ballotKey } from '@/components/votingCenter/useBallot';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import type { SigningTransaction } from '@/components/votingCenter/roleSigning.types';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { AuthMethod } from '../../../../types/auth';
import en from '../../../../messages/en.json';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  provider: undefined as string | undefined,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ locale: 'en' }),
}));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ activeProvider: api.provider }),
}));
vi.mock('@/auth/governanceSession', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/auth/governanceSession')>()),
  readGovernanceIdentity: vi.fn().mockResolvedValue({ credential: 'one' }),
}));

const ref = (n: number) => `${n.toString(16).padStart(64, '0')}#0`;
const hash = 'c'.repeat(64);
const signature = 'a'.repeat(128);
const publicKey = 'b'.repeat(64);
const entry = (n: number): BallotEntry => ({
  action: ref(n),
  choice: 'yes',
  rationale: null,
  includeSurvey: true,
  inBallot: true,
  removedReason: null,
});
function transaction(
  patch: Partial<SigningTransaction> = {},
): SigningTransaction {
  return {
    txHash: hash,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    feeLovelace: '200000',
    votes: [{ action: ref(1), choice: 'yes', title: 'Proposal 1' }],
    state: 'awaiting_signature',
    file: {
      name: 'vote-1.json',
      envelope: { type: 'Tx ConwayEra', description: '', cborHex: '00' },
    },
    commands: {
      sign: `cardano-signer sign --data-hex ${hash} --secret-key drep.skey --json`,
      txid: 'cardano-cli conway transaction txid --tx-file vote-1.json',
      witness:
        'cardano-cli conway transaction witness --tx-body-file vote-1.json',
    },
    ...patch,
  };
}
const plan = (actions: string[]) => ({
  data: {
    groups: [
      {
        votes: actions.map((action) => ({
          action,
          choice: 'yes',
          rationale: null,
          includeSurvey: true,
          survey: null,
          surveyStatus: 'unavailable',
        })),
        feeLovelace: '200000',
        size: 900,
        maxTxSize: 16384,
        overheadBytes: 300,
        voteBytes: actions.map(() => 600),
      },
    ],
  },
});
let tx: SigningTransaction;
const enable = vi.fn();

function wrap(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

beforeEach(() => {
  api.provider = AuthMethod.CARDANO_SIGNER;
  tx = transaction();
  enable.mockReset();
  vi.stubGlobal('cardano', {
    fixture: { name: 'Fixture', icon: '', apiVersion: '1', enable },
  });
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (_k: string, _o: unknown, run: (v: object) => unknown) =>
        run({}),
    },
  });
  api.get.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith('/voting-center/role-votes/batches/'))
      return { data: { batchId: 'batch-1', transactions: [tx] } };
    if (url === '/voting-center/queue')
      return { data: { drep: { id: 'one' }, epoch: 612, actions: [] } };
    if (url.includes('/review') || url.includes('/vote'))
      return {
        data: {
          survey: null,
          sponsorship: { available: true, used: 0, limit: 5 },
        },
      };
    return { data: { entries: [] } };
  });
  api.post
    .mockReset()
    .mockImplementation(async (url: string, body: unknown) => {
      if (url === '/voting-center/role-votes/plan')
        return plan(
          (body as { votes: { action: string }[] }).votes.map((v) => v.action),
        );
      if (url === '/voting-center/role-votes/build')
        return { data: { batchId: 'batch-1', transactions: [tx] } };
      if (url === `/voting-center/role-votes/${hash}/signature`) {
        tx = { ...tx, state: 'ready' };
        return { data: tx };
      }
      if (url === '/voting-center/role-votes/batches/batch-1/send') {
        tx = { ...tx, state: 'submitted' };
        return { data: { batchId: 'batch-1', transactions: [tx] } };
      }
      throw new Error(`unexpected ${url}`);
    });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'locks');
});

async function batchToWallet(donate = false) {
  wrap(<DrepBatch credential="one" actions={[]} ballotEntries={[entry(1)]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Review and sign' }),
  );
  fireEvent.click(await dialog.findByRole('button', { name: 'Continue' }));
  fireEvent.click(
    await dialog.findByRole('button', {
      name: donate ? 'I’ll pay the fee' : '1694.io pays the fee',
    }),
  );
  if (donate)
    fireEvent.click(await dialog.findByRole('button', { name: '₳\u00a02' }));
  else
    fireEvent.click(await dialog.findByRole('button', { name: 'No donation' }));
  return dialog;
}
const signerOption = 'Sign with Cardano Signer or cardano-cli';

test('a Cardano Signer session signs a sponsored batch without enabling a wallet', async () => {
  const dialog = await batchToWallet();
  expect(dialog.getByText(/signed in with Cardano Signer/)).toBeVisible();
  // The wallet path is still offered next to the signer.
  expect(dialog.getByRole('button', { name: 'Fixture' })).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: signerOption }));
  expect(await dialog.findByText(tx.commands.sign)).toBeVisible();
  const build = api.post.mock.calls.find(
    ([url]) => url === '/voting-center/role-votes/build',
  )!;
  expect(build[1]).toMatchObject({
    credential: 'one',
    fee: { mode: 'sponsored' },
    votes: [{ action: ref(1), choice: 'yes', survey: null }],
    groups: [[ref(1)]],
  });
  fireEvent.input(dialog.getByLabelText('Paste signature JSON'), {
    target: { value: JSON.stringify({ signature, publicKey }) },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Check signature' }));
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      `/voting-center/role-votes/${hash}/signature`,
      { method: 'cardano-signer', signature, publicKey, credential: 'one' },
    ),
  );
  const send = await dialog.findByRole('button', {
    name: 'Send signed transactions',
  });
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      '/voting-center/role-votes/batches/batch-1/send',
      undefined,
      { timeout: 120_000 },
    ),
  );
  expect(enable).not.toHaveBeenCalled();
});

test('a send with no answer is reported as unknown, not as failed', async () => {
  const dialog = await batchToWallet();
  fireEvent.click(dialog.getByRole('button', { name: signerOption }));
  fireEvent.input(await dialog.findByLabelText('Paste signature JSON'), {
    target: { value: JSON.stringify({ signature, publicKey }) },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Check signature' }));
  const send = await dialog.findByRole('button', {
    name: 'Send signed transactions',
  });
  await waitFor(() => expect(send).toBeEnabled());
  api.post.mockRejectedValue(new Error('Network Error'));
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    fireEvent.click(send);
    await act(() => vi.advanceTimersByTimeAsync(70_000));
  } finally {
    vi.useRealTimers();
  }
  expect(
    await dialog.findByText(en.votingCenter.roleSigning.sendUnknown),
  ).toBeVisible();
});

test('a wallet session can still download the batch and upload a cardano-cli witness', async () => {
  api.provider = AuthMethod.HOT_WALLET;
  const dialog = await batchToWallet();
  expect(dialog.getByText(/No browser wallet\?/)).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: signerOption }));
  expect(
    await dialog.findByRole('link', { name: 'Download transaction file' }),
  ).toHaveAttribute('download', 'vote-1.json');
  fireEvent.click(dialog.getByText('Other ways to sign'));
  const witness = '{"type":"TxWitness ConwayEra","cborHex":"8200"}';
  fireEvent.change(dialog.getByLabelText('Witness file'), {
    target: { files: [new File([witness], 'vote.witness')] },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Check witness' }));
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      `/voting-center/role-votes/${hash}/signature`,
      { method: 'cardano-cli', witness, credential: 'one' },
    ),
  );
  expect(enable).not.toHaveBeenCalled();
});

test('self-pay and donations stay wallet-only', async () => {
  const dialog = await batchToWallet(true);
  expect(
    dialog.queryByRole('button', { name: signerOption }),
  ).not.toBeInTheDocument();
  expect(dialog.getByText(/needs a browser wallet/)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Fixture' })).toBeVisible();
});

test('an expired transaction is never sent and can be rebuilt', async () => {
  tx = transaction({ expiresAt: new Date(Date.now() - 1000).toISOString() });
  const dialog = await batchToWallet();
  fireEvent.click(dialog.getByRole('button', { name: signerOption }));
  expect(
    (await dialog.findAllByText('These transactions expired')).length,
  ).toBeGreaterThan(0);
  expect(
    dialog.getByRole('button', { name: 'Send signed transactions' }),
  ).toBeDisabled();
  tx = transaction();
  fireEvent.click(
    dialog.getByRole('button', { name: 'Build a new transaction' }),
  );
  await waitFor(() =>
    expect(
      api.post.mock.calls.filter(
        ([url]) => url === '/voting-center/role-votes/build',
      ),
    ).toHaveLength(2),
  );
  expect(api.post).not.toHaveBeenCalledWith(
    '/voting-center/role-votes/batches/batch-1/send',
  );
});

test('a refused sponsorship points back to a wallet instead of building', async () => {
  api.post.mockImplementation(async (url: string) => {
    if (url === '/voting-center/role-votes/plan')
      throw Object.assign(new Error('refused'), {
        isAxiosError: true,
        response: { status: 409, data: { code: 'sponsorship_limit_reached' } },
      });
    throw new Error(`unexpected ${url}`);
  });
  const dialog = await batchToWallet();
  fireEvent.click(dialog.getByRole('button', { name: signerOption }));
  expect(
    await dialog.findByText('The sponsored fee is not available'),
  ).toBeVisible();
});

test('the single vote dialog offers the signer path for a sponsored vote', async () => {
  const { client } = wrap(
    <DrepVoteDialog
      scope={{
        credential: 'one',
        actionRef: ref(1),
        network: CONFIGURED_NETWORK_ID,
      }}
      title="Proposal 1"
      choice="yes"
      rationale={null}
      label="Vote now"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Vote now' }));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(await dialog.findByRole('button', { name: /^Yes/ }));
  fireEvent.click(
    await dialog.findByRole('button', { name: 'Skip rationale' }),
  );
  fireEvent.click(
    await dialog.findByRole('button', { name: /1694\.io pays the fee/ }),
  );
  const refresh = vi.spyOn(client, 'invalidateQueries');
  fireEvent.click(await dialog.findByRole('button', { name: signerOption }));
  expect(await dialog.findByText(tx.commands.sign)).toBeVisible();
  const build = api.post.mock.calls.find(
    ([url]) => url === '/voting-center/role-votes/build',
  )!;
  expect(build[1]).toMatchObject({
    credential: 'one',
    fee: { mode: 'sponsored' },
    votes: [{ action: ref(1), choice: 'yes', rationale: null }],
  });
  fireEvent.input(dialog.getByLabelText('Paste signature JSON'), {
    target: { value: JSON.stringify({ signature, publicKey }) },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Check signature' }));
  fireEvent.click(
    await dialog.findByRole('button', { name: 'Send signed transactions' }),
  );
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      '/voting-center/role-votes/batches/batch-1/send',
      undefined,
      { timeout: 120_000 },
    ),
  );
  await waitFor(() =>
    expect(refresh).toHaveBeenCalledWith({
      queryKey: votingCenterKey('one', 'queue'),
    }),
  );
  expect(refresh).toHaveBeenCalledWith({ queryKey: ballotKey('one') });
  expect(push).toHaveBeenCalledOnce();
  expect(push.mock.calls[0][0]).toBe(`/en/transactions/${tx.txHash}`);
  expect(findReceipt(tx.txHash)).toMatchObject({
    fees: true,
    subject: { kind: 'vote', choice: 'yes', title: 'Proposal 1' },
  });
  expect(enable).not.toHaveBeenCalled();
});

test('the single vote dialog keeps self-pay wallet-only', async () => {
  wrap(
    <DrepVoteDialog
      scope={{
        credential: 'one',
        actionRef: ref(1),
        network: CONFIGURED_NETWORK_ID,
      }}
      title="Proposal 1"
      choice="yes"
      rationale={null}
      label="Vote now"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Vote now' }));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(await dialog.findByRole('button', { name: /^Yes/ }));
  fireEvent.click(
    await dialog.findByRole('button', { name: 'Skip rationale' }),
  );
  fireEvent.click(await dialog.findByRole('button', { name: 'I pay the fee' }));
  fireEvent.click(await dialog.findByRole('button', { name: 'No donation' }));
  expect(await dialog.findByText(/needs a browser wallet/)).toBeVisible();
  expect(
    dialog.queryByRole('button', { name: signerOption }),
  ).not.toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Fixture' })).toBeVisible();
});
