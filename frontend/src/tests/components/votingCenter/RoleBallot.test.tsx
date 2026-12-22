import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { addressHexToBech32 } from '@/lib/cardano/address';
import { RoleBallot } from '@/components/votingCenter/RoleBallot';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import en from '../../../../messages/en.json';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: false }),
}));
const batchId = 'c0d95cd4-493b-4cdf-ac35-8acafcf2713d';
const batchList = '/voting-center/role-votes/batches';
const action = `${'a'.repeat(64)}#0`;
const survey = { txHash: 'b'.repeat(64), index: 0, source: 'platform' };
const session = {
  role: 'spo' as const,
  credential: 'pool1example',
  expiresAt: '2027-01-01',
};
let entries: BallotEntry[];
const group = () => ({
  votes: entries
    .filter((e) => e.inBallot)
    .map((e) => ({
      ...e,
      survey: e.includeSurvey ? survey : null,
      surveyStatus: e.includeSurvey ? 'included' : 'opted_out',
    })),
  size: 900,
  maxTxSize: 2048,
  overheadBytes: 300,
  voteBytes: [600],
  feeLovelace: '200000',
});
function show(
  actionRef?: string,
  role: 'spo' | 'committee' | 'drep' = 'spo',
  rationale = false,
) {
  const page = render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RoleBallot
          session={{ ...session, role }}
          actionRef={actionRef}
          rationale={rationale}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  if (!actionRef && role !== 'drep') {
    fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
    openReview();
  }
  return page;
}
function openReview() {
  fireEvent.click(screen.getByRole('button', { name: /^Review ballot \(/ }));
}
const builderRegion = () =>
  screen.getByRole('region', { name: 'Transaction builder' });
async function toPrepare() {
  const ballot = within(builderRegion());
  const next = await ballot.findByRole('button', { name: 'Review and sign' });
  await vi.waitFor(() => expect(next).toBeEnabled());
  fireEvent.click(next);
  fireEvent.click(
    await ballot.findByRole('button', { name: en.votingFees.sponsored }),
  );
  fireEvent.click(await ballot.findByRole('button', { name: 'No donation' }));
  return ballot.findByRole('button', { name: 'Sign your votes' });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  entries = [
    {
      action,
      choice: 'yes',
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      removedReason: null,
    },
  ];
  api.get.mockImplementation(async (url: string) => {
    if (url === batchList) return { data: { batches: [] } };
    if (url === '/voting-center/ballot') return { data: { entries } };
    if (url.endsWith('/eligibility')) return { data: { eligible: true } };
    if (url.endsWith('/sponsorship'))
      return { data: { available: true, used: 3, limit: 10 } };
    return {
      data: {
        actions: [
          {
            action,
            type: 'info',
            expiryEpoch: 614,
            title: 'A governance action',
          },
        ],
      },
    };
  });
  api.put.mockImplementation(async (_url: string, value: BallotEntry) => {
    entries = [{ ...value, action, removedReason: null }];
    return { data: { entries } };
  });
  api.post.mockImplementation(async () => ({ data: { groups: [group()] } }));
});
test.each(['spo', 'committee'] as const)(
  'restores the %s ballot layout after returning from read view',
  async (role) => {
    const { container } = show(undefined, role);
    expect(await screen.findByText('Transaction 1 of 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Read view' }));
    expect(container.querySelector('[data-ballot-page]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
    expect(
      screen.queryByRole('region', { name: 'Transaction builder' }),
    ).not.toBeInTheDocument();
    openReview();
    expect(await screen.findByText('Transaction 1 of 1')).toBeVisible();
    expect(container.querySelector('.ballot-dock')).toBeNull();
  },
);

test('reviews a DRep offline ballot inline without replacing the voting card', async () => {
  const { container } = show(undefined, 'drep');
  const toggle = await screen.findByRole('button', {
    name: 'Review ballot (1)',
  });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(
    screen.queryByRole('region', { name: 'Transaction builder' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('complementary', { name: 'Your ballot' }),
  ).not.toBeInTheDocument();
  const choice = await screen.findByRole('radio', { name: 'Yes' });
  expect(choice.closest('.cast-card footer')).not.toBeNull();
  expect(container.querySelector('.ballot-dock')).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const builder = within(
    screen.getByRole('region', { name: 'Transaction builder' }),
  );
  expect(await builder.findByText('Transaction 1 of 1')).toBeVisible();
  expect(
    builder.getByRole('combobox', { name: 'Vote on A governance action' }),
  ).toBeVisible();
  expect(choice).toBeVisible();
  fireEvent.click(builder.getByRole('button', { name: 'Review and sign' }));
  expect(
    await builder.findByRole('button', { name: en.votingFees.sponsored }),
  ).toBeVisible();
  expect(api.post.mock.calls.map(([url]) => url)).not.toContain(
    '/voting-center/role-votes/build',
  );
  fireEvent.click(toggle);
  expect(choice).toBeVisible();
  expect(
    screen.queryByRole('region', { name: 'Transaction builder' }),
  ).not.toBeInTheDocument();
});

test('opens the rationale editor over the ballot for an eligible committee vote', async () => {
  show(action, 'committee');
  fireEvent.click(
    await screen.findByRole('button', {
      name: en.votingCenter.ballot.rationaleLabel,
    }),
  );
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

test('does not offer the committee rationale link to a stake pool', async () => {
  show(action, 'spo');
  await screen.findByText('A governance action');
  expect(
    screen.queryByRole('button', {
      name: en.votingCenter.ballot.rationaleLabel,
    }),
  ).not.toBeInTheDocument();
});

test('opens the role-scoped editor with a saved committee draft', async () => {
  entries = [{ ...entries[0], rationaleDraft: 'My committee assessment' }];
  show(action, 'committee', true);
  expect(
    await screen.findByRole('heading', {
      name: en.votingCenter.rationale.title,
    }),
  ).toBeVisible();
  expect(await screen.findByText('My committee assessment')).toBeVisible();
  expect(
    screen.queryByText(en.votingCenter.rationale.notesSignIn),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: en.noteRationale.useNote }),
  ).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test('publishes the reviewed rationale and attaches it without building a vote', async () => {
  entries = [{ ...entries[0], rationaleDraft: 'Review complete' }];
  const url = `ipfs://bafy${'a'.repeat(55)}`;
  api.post.mockResolvedValueOnce({ data: { url } });
  api.put.mockImplementation(
    async (path: string, value: { rationale: BallotEntry['rationale'] }) => {
      if (path.endsWith('/rationale')) {
        entries = [{ ...entries[0], choice: 'no', rationale: value.rationale }];
      }
      return { data: { entries } };
    },
  );
  show(action, 'committee', true);
  await screen.findByText('Review complete');
  fireEvent.click(
    screen.getByRole('button', {
      name: en.votingCenter.rationale.review,
    }),
  );
  fireEvent.click(
    await screen.findByRole('button', {
      name: en.votingCenter.rationale.publish,
    }),
  );
  expect(
    await screen.findByText(en.votingCenter.rationale.published),
  ).toBeVisible();
  expect(api.post).toHaveBeenCalledExactlyOnceWith(
    `/voting-center/actions/${encodeURIComponent(action)}/rationale`,
    expect.objectContaining({
      role: 'committee',
      credential: session.credential,
      metadataText: expect.stringContaining('Review complete'),
    }),
    expect.anything(),
  );
  expect(entries[0].rationale).toEqual({
    url,
    hash: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(entries[0].choice).toBe('no');
  expect(api.put).toHaveBeenLastCalledWith(
    `/voting-center/ballot/${encodeURIComponent(action)}/rationale`,
    { text: 'Review complete', rationale: entries[0].rationale },
    { params: { credential: session.credential, role: 'committee' } },
  );
});

test('restores a published committee rationale from the ballot on a fresh device', async () => {
  const url = `ipfs://bafy${'a'.repeat(55)}`;
  entries = [
    {
      ...entries[0],
      rationaleDraft: 'Review complete',
      rationale: { url, hash: 'b'.repeat(64) },
    },
  ];
  show(action, 'committee', true);
  expect(await screen.findByText(url)).toBeVisible();
  expect(screen.getByText(en.votingCenter.rationale.published)).toBeVisible();
  expect(api.put).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
});

test('does not open a committee rationale from a direct link without a ballot vote', async () => {
  entries = [];
  show(action, 'committee', true);
  await screen.findByRole('link', { name: en.votingCenter.rationale.back });
  await vi.waitFor(() =>
    expect(
      screen.queryByRole('status', { name: en.votingCenter.loading }),
    ).not.toBeInTheDocument(),
  );
  expect(
    screen.queryByRole('heading', { name: en.votingCenter.rationale.title }),
  ).not.toBeInTheDocument();
});

test('loads the role-scoped ballot after remount and shows server transaction bytes and survey destination', async () => {
  const page = show();
  expect(await screen.findByText('Transaction 1 of 1')).toBeInTheDocument();
  expect(
    screen.getByRole('img', { name: 'Transaction 1 is 44% full' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/900 of 2,048 bytes/)).toBeInTheDocument();
  expect(
    screen.getByText(new RegExp(`CIP-179 survey ${survey.txHash}#0`)),
  ).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith(
    '/voting-center/ballot',
    expect.objectContaining({
      params: { credential: session.credential, role: 'spo' },
    }),
  );
  page.unmount();
  show();
  expect(await screen.findByText('Transaction 1 of 1')).toBeInTheDocument();
});
test.each(['sponsorship_limit_reached', 'sponsorship_unavailable'] as const)(
  'shows the fee fallback when planning returns %s',
  async (code) => {
    api.post.mockRejectedValueOnce({ response: { data: { code } } });
    show();
    const ballot = builderRegion();
    fireEvent.click(
      await within(ballot).findByRole('button', { name: 'Review and sign' }),
    );
    expect(
      await within(ballot).findByText(en.votingFees[code]),
    ).toBeInTheDocument();
    expect(
      within(ballot).getByRole('button', { name: en.votingFees.sponsored }),
    ).toBeDisabled();
    expect(
      within(ballot).getByRole('button', { name: en.votingFees.selfPay }),
    ).toBeEnabled();
  },
);
test('does not ask for a sponsored plan the server has said it cannot fund', async () => {
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string) =>
    url.endsWith('/sponsorship')
      ? { data: { available: false, used: 0, limit: 10 } }
      : get(url),
  );
  show();
  const ballot = builderRegion();
  fireEvent.click(
    await within(ballot).findByRole('button', { name: 'Review and sign' }),
  );
  expect(
    await within(ballot).findByText(en.votingFees.sponsorship_unavailable),
  ).toBeInTheDocument();
  expect(
    api.post.mock.calls.filter(([url]) => String(url).endsWith('/plan')),
  ).toHaveLength(0);
  expect(
    within(ballot).queryByText(en.votingCenter.ballot.planFailed),
  ).not.toBeInTheDocument();
});
test('removal preserves a newer choice saved in another tab', async () => {
  show();
  await screen.findByText('Transaction 1 of 1');
  entries = [{ ...entries[0], choice: 'no', includeSurvey: false }];
  api.post.mockImplementationOnce(async (_url, expected) => {
    if (expected.choice === entries[0].choice)
      entries = [{ ...entries[0], inBallot: false }];
    return { data: { entries } };
  });
  fireEvent.click(
    within(builderRegion()).getByRole('button', { name: 'Remove from ballot' }),
  );
  await vi.waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      `/voting-center/ballot/${encodeURIComponent(action)}/remove`,
      { choice: 'yes', rationale: null, includeSurvey: true, inBallot: true },
      { params: { credential: session.credential, role: 'spo' } },
    ),
  );
  expect(api.put).not.toHaveBeenCalled();
  expect(
    await screen.findByText('Survey answer not included by your choice.'),
  ).toBeInTheDocument();
});
test('blocks building after a failed survey preference save until retry succeeds', async () => {
  show();
  await screen.findByText('Transaction 1 of 1');
  api.put.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'Include the survey answer if available',
    }),
  );
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(screen.getByRole('button', { name: 'Review and sign' })).toBeEnabled();
  const sign = await toPrepare();
  expect(sign).toBeDisabled();
  fireEvent.click(sign);
  expect(api.post).not.toHaveBeenCalledWith(
    '/voting-center/role-votes/build',
    expect.anything(),
  );
  fireEvent.click(retry);
  expect(
    await screen.findByRole('button', { name: 'Review and sign' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Sign your votes' }),
  ).not.toBeInTheDocument();
  expect(
    await screen.findByText('Survey answer not included by your choice.'),
  ).toBeInTheDocument();
});
test('shows a retry without a mobile dock when adding the first vote fails', async () => {
  entries = [{ ...entries[0], inBallot: false }];
  api.put.mockRejectedValueOnce(new Error('offline'));
  const { container } = show();
  fireEvent.click(await screen.findByRole('button', { name: 'Add to ballot' }));
  const retry = await within(builderRegion()).findByRole('button', {
    name: 'Try again',
  });
  expect(container.querySelector('.ballot-dock')).toBeNull();
  fireEvent.click(retry);
  expect(await screen.findByText('Transaction 1 of 1')).toBeInTheDocument();
});
test('survey opt-out persists, is replanned and differs from an unavailable survey', async () => {
  show();
  await screen.findByText('Transaction 1 of 1');
  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'Include the survey answer if available',
    }),
  );
  await vi.waitFor(() => expect(api.put).toHaveBeenCalled());
  expect(
    await screen.findByText('Survey answer not included by your choice.'),
  ).toBeInTheDocument();
  expect(api.post).toHaveBeenLastCalledWith(
    '/voting-center/role-votes/plan',
    expect.objectContaining({
      votes: [expect.objectContaining({ includeSurvey: false })],
    }),
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
});
test('a changed server plan clears the review and requires review again, never retries a stale build', async () => {
  show();
  await screen.findByText('Transaction 1 of 1');
  api.post.mockRejectedValueOnce({
    response: { data: { code: 'vote_survey_changed' } },
  });
  fireEvent.click(await toPrepare());
  expect(
    await screen.findByText(
      'The ballot changed. Review the updated transactions before signing.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Sign your votes' }),
  ).not.toBeInTheDocument();
  fireEvent.click(
    within(builderRegion()).getByRole('button', {
      name: 'Review ballot',
    }),
  );
  expect(
    await screen.findByRole('button', { name: 'Sign your votes' }),
  ).toBeEnabled();
});
test('a failed ballot read cannot build or overwrite a saved ballot and offers retry', async () => {
  api.get.mockImplementation(async (url: string) => {
    if (url === '/voting-center/ballot') throw new Error('offline');
    return { data: { actions: [] } };
  });
  show();
  expect(
    await within(builderRegion()).findByText(
      'Your ballot could not be loaded.',
    ),
  ).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
  expect(api.put).not.toHaveBeenCalled();
  expect(
    within(builderRegion()).getByRole('button', {
      name: 'Try again',
    }),
  ).toBeEnabled();
});

test('names closed actions outside the hidden desktop ballot when the last vote leaves', async () => {
  entries = [{ ...entries[0], inBallot: false, removedReason: 'closed' }];
  const { container } = show();
  expect(
    await screen.findByText(
      /left the ballot: the action is no longer open for voting/,
    ),
  ).toBeVisible();
  expect(container.querySelector('.ballot-dock')).toBeNull();
});

test.each(['spo', 'committee'] as const)(
  'resumes saved %s signing progress without browser storage or submission',
  async (role) => {
    entries = [];
    api.get.mockImplementation(async (url: string) => {
      if (url === batchList)
        return { data: { batches: [{ batchId, transactionCount: 1 }] } };
      if (url === `${batchList}/${batchId}`)
        return {
          data: {
            batchId,
            transactions: [
              {
                txHash: 'a'.repeat(64),
                expiresAt: new Date(Date.now() + 3600000).toISOString(),
                mode: 'sponsored',
                feeLovelace: '200000',
                votes: [{ action, choice: 'yes' }],
                state: 'ready',
                file: {
                  name: 'vote.json',
                  envelope: { type: 'Tx', description: '', cborHex: '00' },
                },
                commands: { sign: 'sign', txid: 'txid', witness: 'witness' },
              },
            ],
          },
        };
      return { data: { entries: [], actions: [] } };
    });
    show(undefined, role);
    expect(localStorage.length).toBe(0);
    expect(api.get).not.toHaveBeenCalledWith(`${batchList}/${batchId}`);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Resume batch 1 (1 transaction)',
      }),
    );
    expect(
      await screen.findByText('Continue signing where you left off.'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 of 1 transaction signed')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: en.votingCenter.roleSigning.send }),
    ).toBeEnabled();
    expect(api.post).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  },
);

test('does not open a stale browser-stored batch omitted by the server', async () => {
  localStorage.setItem(`1694:role-batch:spo:${session.credential}`, batchId);
  show();
  await screen.findByText('Transaction 1 of 1');
  expect(
    screen.queryByRole('button', {
      name: /Resume batch|Your transactions are still here/,
    }),
  ).not.toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalledWith(`${batchList}/${batchId}`);
});

test('does not switch to saved signing progress while preparing a new batch', async () => {
  const get = api.get.getMockImplementation();
  api.get.mockImplementation(async (url: string, options?: unknown) => {
    if (url === batchList)
      return { data: { batches: [{ batchId, transactionCount: 1 }] } };
    return get?.(url, options);
  });
  let rejectBuild: (error: Error) => void = () => {};
  api.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/build'))
      return new Promise((_, reject) => {
        rejectBuild = reject;
      });
    return { data: { groups: [group()] } };
  });
  show();
  const resume = await screen.findByRole('button', {
    name: 'Resume batch 1 (1 transaction)',
  });
  expect(resume).toBeEnabled();
  const sign = await toPrepare();
  await vi.waitFor(() => expect(sign).toBeEnabled());
  fireEvent.click(sign);
  await vi.waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      '/voting-center/role-votes/build',
      expect.anything(),
    ),
  );
  expect(resume).toBeDisabled();
  fireEvent.click(resume);
  expect(api.get).not.toHaveBeenCalledWith(`${batchList}/${batchId}`);
  rejectBuild(new Error('offline'));
  await vi.waitFor(() => expect(resume).toBeEnabled());
});

test('walks the role ballot one decision at a time and keeps earlier steps editable', async () => {
  show(undefined, 'committee');
  const ballot = within(builderRegion());
  const step = (name: string) =>
    ballot.getByRole('button', { name: new RegExp(name) });
  expect(await ballot.findByText('Transaction 1 of 1')).toBeInTheDocument();
  expect(step('Your ballot')).toHaveAttribute('aria-expanded', 'true');
  expect(step('Prepare transactions')).toHaveAttribute('aria-disabled', 'true');
  expect(step('Your ballot')).not.toHaveFocus();
  fireEvent.click(ballot.getByRole('button', { name: 'Review and sign' }));
  expect(step('Transaction fee')).toHaveAttribute('aria-expanded', 'true');
  expect(step('Transaction fee')).toHaveFocus();
  expect(
    ballot.getByText(en.votingCenter.roleBallot.steps.feeWallet),
  ).toBeInTheDocument();
  expect(
    ballot.queryByText(en.votingCenter.rolePayment.walletRequired),
  ).not.toBeInTheDocument();
  expect(ballot.queryByText('Transaction 1 of 1')).not.toBeInTheDocument();
  fireEvent.click(
    ballot.getByRole('button', { name: en.votingFees.sponsored }),
  );
  expect(step('Add a donation')).toHaveAttribute('aria-expanded', 'true');
  expect(ballot.getByRole('button', { name: '5 ADA' })).toBeDisabled();
  fireEvent.click(ballot.getByRole('button', { name: 'No donation' }));
  expect(step('Prepare transactions')).toHaveAttribute('aria-expanded', 'true');
  expect(step('Your ballot')).toHaveTextContent('1 vote');
  expect(step('Transaction fee')).toHaveTextContent(en.votingFees.sponsored);
  expect(
    ballot.getByRole('button', { name: 'Sign your votes' }),
  ).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalledWith(
    '/voting-center/role-votes/build',
    expect.anything(),
  );
  fireEvent.click(step('Your ballot'));
  expect(step('Your ballot')).toHaveAttribute('aria-expanded', 'true');
  expect(step('Your ballot')).toHaveFocus();
  expect(
    ballot.queryByRole('button', { name: 'Sign your votes' }),
  ).not.toBeInTheDocument();
});

test('paying the fee yourself asks for a payment wallet, then allows a donation from it', async () => {
  const wallet = {
    getChangeAddress: async () => 'addr_test1payer',
    getUtxos: async () => [],
  };
  vi.stubGlobal('cardano', {
    lace: { name: 'Lace', apiVersion: '1', enable: async () => wallet },
  });
  show();
  const ballot = within(builderRegion());
  const step = (name: string) =>
    ballot.getByRole('button', { name: new RegExp(name) });
  fireEvent.click(
    await ballot.findByRole('button', { name: 'Review and sign' }),
  );
  fireEvent.click(ballot.getByRole('button', { name: en.votingFees.selfPay }));
  expect(step('Payment wallet')).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(await ballot.findByRole('button', { name: 'Lace' }));
  await vi.waitFor(() =>
    expect(step('Add a donation')).toHaveAttribute('aria-expanded', 'true'),
  );
  expect(step('Payment wallet')).toHaveTextContent('Lace');
  fireEvent.click(ballot.getByRole('button', { name: '5 ADA' }));
  expect(step('Prepare transactions')).toHaveAttribute('aria-expanded', 'true');
  await vi.waitFor(() =>
    expect(api.post).toHaveBeenLastCalledWith(
      '/voting-center/role-votes/plan',
      expect.objectContaining({
        fee: expect.objectContaining({
          mode: 'self-pay',
          donationLovelace: '5000000',
        }),
      }),
      expect.anything(),
    ),
  );
});

test('prepares an offline-funded ballot without a browser wallet', async () => {
  vi.stubGlobal('cardano', {});
  show();
  const ballot = within(builderRegion());
  fireEvent.click(
    await ballot.findByRole('button', { name: 'Review and sign' }),
  );
  fireEvent.click(ballot.getByRole('button', { name: en.votingFees.selfPay }));
  expect(ballot.getByText(/No Cardano browser wallet was found/)).toBeVisible();
  fireEvent.click(ballot.getByRole('button', { name: 'Pay and sign offline' }));
  const address = addressHexToBech32(
    `6${CONFIGURED_NETWORK_ID === 1 ? 1 : 0}${'ab'.repeat(28)}`,
  );
  const textbox = ballot.getByRole('textbox', {
    name: 'Public payment address',
  });
  const useAddress = ballot.getByRole('button', {
    name: 'Use this payment address',
  });
  api.post.mockClear();
  fireEvent.change(textbox, { target: { value: 'not a public address' } });
  fireEvent.click(useAddress);
  expect(
    ballot.getByText(/Enter a key-controlled payment address/),
  ).toBeVisible();
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.change(
    ballot.getByRole('textbox', { name: 'Public payment address' }),
    {
      target: { value: address },
    },
  );
  fireEvent.click(
    ballot.getByRole('button', { name: 'Use this payment address' }),
  );
  await vi.waitFor(() =>
    expect(api.post).toHaveBeenLastCalledWith(
      '/voting-center/role-votes/plan',
      expect.objectContaining({
        fee: { mode: 'self-pay', offlineAddress: address },
      }),
      expect.anything(),
    ),
  );
  expect(
    ballot.queryByRole('button', { name: 'Add a donation' }),
  ).not.toBeInTheDocument();
});

test('identifies untitled eligible actions by ID on the cast card', async () => {
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string, ...rest: unknown[]) =>
    url.endsWith('/queue')
      ? { data: { actions: [{ action, type: 'info', expiryEpoch: 614 }] } }
      : get(url, ...rest),
  );
  show();
  const card = await screen.findByRole('article');
  expect(within(card).getByRole('link', { name: action })).toBeVisible();
});

test('returns to the ballot step when a vote is added from the queue, without moving focus', async () => {
  const second = `${'c'.repeat(64)}#0`;
  entries = [entries[0], { ...entries[0], action: second, inBallot: false }];
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string, ...rest: unknown[]) =>
    url.endsWith('/queue')
      ? {
          data: {
            actions: [
              { action, type: 'info', expiryEpoch: 614, title: 'First' },
              { action: second, type: 'info', expiryEpoch: 615, title: 'Next' },
            ],
          },
        }
      : get(url, ...rest),
  );
  api.put.mockImplementation(async (url: string, value: BallotEntry) => {
    const target = decodeURIComponent(url.split('/').pop()!);
    entries = entries.map((entry) =>
      entry.action === target ? { ...entry, ...value, action: target } : entry,
    );
    return { data: { entries } };
  });
  show();
  const ballot = within(builderRegion());
  const step = (name: string) =>
    ballot.getByRole('button', { name: new RegExp(name) });
  const next = await ballot.findByRole('button', { name: 'Review and sign' });
  await vi.waitFor(() => expect(next).toBeEnabled());
  fireEvent.click(next);
  expect(step('Transaction fee')).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: /Next/ }));
  const link = screen.getByRole('link', { name: 'Next' });
  link.focus();
  fireEvent.click(screen.getByRole('button', { name: 'Add to ballot' }));
  await vi.waitFor(() =>
    expect(step('Your ballot')).toHaveAttribute('aria-expanded', 'true'),
  );
  expect(step('Transaction fee')).toHaveAttribute('aria-disabled', 'true');
  expect(link).toHaveFocus();
  fireEvent.click(ballot.getByRole('button', { name: 'Review and sign' }));
  expect(step('Transaction fee')).toHaveAttribute('aria-expanded', 'true');
});

test('returns to the ballot with a sent-votes notice once the batch is sent', async () => {
  entries = [];
  let state = 'ready';
  const tx = () => ({
    txHash: 'a'.repeat(64),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    mode: 'sponsored',
    feeLovelace: '200000',
    votes: [{ action, choice: 'yes' }],
    state,
    file: {
      name: 'vote.json',
      envelope: { type: 'Tx', description: '', cborHex: '00' },
    },
    commands: { sign: 'sign', txid: 'txid', witness: 'witness' },
  });
  api.get.mockImplementation(async (url: string) => {
    if (url === batchList)
      return {
        data: {
          batches: state === 'ready' ? [{ batchId, transactionCount: 1 }] : [],
        },
      };
    if (url === `${batchList}/${batchId}`)
      return { data: { batchId, transactions: [tx()] } };
    return { data: { entries: [], actions: [] } };
  });
  api.post.mockImplementation(async (url: string) => {
    if (url === `${batchList}/${batchId}/send`) {
      state = 'submitted';
      return { data: { batchId, transactions: [tx()] } };
    }
    return { data: { groups: [] } };
  });
  show(undefined, 'spo');
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Resume batch 1 (1 transaction)',
    }),
  );
  const send = await screen.findByRole('button', {
    name: en.votingCenter.roleSigning.send,
  });
  await vi.waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  const notice = await screen.findByRole('region', {
    name: en.votingCenter.sentVotes.label,
  });
  expect(
    screen.queryByRole('heading', { name: en.votingCenter.roleSigning.title }),
  ).not.toBeInTheDocument();
  expect(within(notice).getByText('1 vote sent')).toBeInTheDocument();
  expect(
    within(notice).getByText(en.votingCenter.sentVotes.confirming),
  ).toBeInTheDocument();
  expect(
    within(notice).getByRole('link', { name: /View transaction 1 of 1/ }),
  ).toHaveAttribute('href', expect.stringContaining('a'.repeat(64)));
  await vi.waitFor(() =>
    expect(
      screen.queryByRole('button', { name: /Resume batch/ }),
    ).not.toBeInTheDocument(),
  );
  fireEvent.click(
    within(notice).getByRole('button', {
      name: en.votingCenter.sentVotes.dismiss,
    }),
  );
  expect(
    screen.queryByRole('region', { name: en.votingCenter.sentVotes.label }),
  ).not.toBeInTheDocument();
});

test('does not call a send with a pending outcome a failure', async () => {
  entries = [];
  let state = 'ready';
  const tx = () => ({
    txHash: 'c'.repeat(64),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    mode: 'sponsored',
    feeLovelace: '200000',
    votes: [{ action, choice: 'yes' }],
    state,
    file: {
      name: 'vote.json',
      envelope: { type: 'Tx', description: '', cborHex: '00' },
    },
    commands: { sign: 'sign', txid: 'txid', witness: 'witness' },
  });
  api.get.mockImplementation(async (url: string) => {
    if (url === batchList)
      return {
        data: {
          batches: state === 'ready' ? [{ batchId, transactionCount: 1 }] : [],
        },
      };
    if (url === `${batchList}/${batchId}`)
      return { data: { batchId, transactions: [tx()] } };
    return { data: { entries: [], actions: [] } };
  });
  api.post.mockImplementation(async (url: string) => {
    if (url === `${batchList}/${batchId}/send`) {
      state = 'pending';
      return { data: { batchId, transactions: [tx()] } };
    }
    return { data: { groups: [] } };
  });
  show(undefined, 'spo');
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Resume batch 1 (1 transaction)',
    }),
  );
  const send = await screen.findByRole('button', {
    name: en.votingCenter.roleSigning.send,
  });
  await vi.waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  expect(
    await screen.findByText(en.votingCenter.roleSigning.sendUnknown),
  ).toBeVisible();
  expect(
    screen.queryByText(en.votingCenter.roleSigning.sendFailed),
  ).not.toBeInTheDocument();
});

test('shows the notice from the send response and refreshes the ballot once on chain', async () => {
  entries = [];
  let state = 'ready';
  let ballotReads = 0;
  const tx = () => ({
    txHash: 'b'.repeat(64),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    mode: 'sponsored',
    feeLovelace: '200000',
    votes: [{ action, choice: 'yes' }],
    state,
    file: {
      name: 'vote.json',
      envelope: { type: 'Tx', description: '', cborHex: '00' },
    },
    commands: { sign: 'sign', txid: 'txid', witness: 'witness' },
  });
  api.get.mockImplementation(async (url: string) => {
    if (url === batchList)
      return {
        data: {
          batches: state === 'ready' ? [{ batchId, transactionCount: 1 }] : [],
        },
      };
    if (url === `${batchList}/${batchId}`) {
      if (state !== 'ready') throw new Error('read failed');
      return { data: { batchId, transactions: [tx()] } };
    }
    if (url === '/voting-center/ballot') ballotReads += 1;
    return { data: { entries: [], actions: [] } };
  });
  api.post.mockImplementation(async (url: string) => {
    if (url === `${batchList}/${batchId}/send`) {
      state = 'confirmed';
      return { data: { batchId, transactions: [tx()] } };
    }
    return { data: { groups: [] } };
  });
  show(undefined, 'spo');
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Resume batch 1 (1 transaction)',
    }),
  );
  const send = await screen.findByRole('button', {
    name: en.votingCenter.roleSigning.send,
  });
  await vi.waitFor(() => expect(send).toBeEnabled());
  const before = ballotReads;
  fireEvent.click(send);
  const notice = await screen.findByRole('region', {
    name: en.votingCenter.sentVotes.label,
  });
  expect(
    within(notice).getByText(en.votingCenter.sentVotes.onChain),
  ).toBeInTheDocument();
  await vi.waitFor(() => expect(ballotReads).toBeGreaterThan(before));
});
