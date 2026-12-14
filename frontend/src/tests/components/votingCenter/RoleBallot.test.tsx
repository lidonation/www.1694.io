import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { RoleBallot } from '@/components/votingCenter/RoleBallot';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import en from '../../../../messages/en.json';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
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
function show(actionRef?: string, role: 'spo' | 'committee' = 'spo') {
  const page = render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RoleBallot session={{ ...session, role }} actionRef={actionRef} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  if (!actionRef)
    fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
  return page;
}
beforeEach(() => {
  vi.clearAllMocks();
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
    const page = container.querySelector<HTMLElement>('[data-ballot-page]');
    const column = screen.getByRole('complementary');
    expect(page?.style.getPropertyValue('--ballot-dock-height')).toBe('0px');
    expect(column.style.getPropertyValue('--sticky-aside-top')).toBe('24px');
  },
);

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
    const ballot = screen.getByRole('complementary');
    expect(
      await within(ballot).findByText(en.votingFees[code]),
    ).toBeInTheDocument();
    expect(
      within(ballot).getByRole('button', { name: 'Connect a wallet' }),
    ).toBeEnabled();
  },
);
test('removal preserves a newer choice saved in another tab', async () => {
  show();
  await screen.findByText('Transaction 1 of 1');
  entries = [{ ...entries[0], choice: 'no', includeSurvey: false }];
  api.post.mockImplementationOnce(async (_url, expected) => {
    if (expected.choice === entries[0].choice)
      entries = [{ ...entries[0], inBallot: false }];
    return { data: { entries } };
  });
  fireEvent.click(screen.getByRole('button', { name: 'Remove from ballot' }));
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
  const sign = screen.getByRole('button', { name: 'Sign your votes' });
  expect(sign).toBeDisabled();
  fireEvent.click(sign);
  expect(api.post).not.toHaveBeenCalledWith(
    '/voting-center/role-votes/build',
    expect.anything(),
  );
  fireEvent.click(retry);
  expect(
    await screen.findByText('Survey answer not included by your choice.'),
  ).toBeInTheDocument();
  await vi.waitFor(() => expect(sign).toBeEnabled());
});
test('shows a retry without a mobile dock when adding the first vote fails', async () => {
  entries = [{ ...entries[0], inBallot: false }];
  api.put.mockRejectedValueOnce(new Error('offline'));
  const { container } = show();
  fireEvent.click(await screen.findByRole('button', { name: 'Add to ballot' }));
  const notices = container.querySelector<HTMLElement>(
    '.ballot-empty-notices',
  )!;
  const retry = await within(notices).findByRole('button', {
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
  fireEvent.click(screen.getByRole('button', { name: 'Sign your votes' }));
  expect(
    await screen.findByText(
      'The ballot changed. Review the updated transactions before signing.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Sign your votes' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Review ballot' }));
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
    await within(screen.getByRole('complementary')).findByText(
      'Your ballot could not be loaded.',
    ),
  ).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
  expect(api.put).not.toHaveBeenCalled();
  expect(
    within(screen.getByRole('complementary')).getByRole('button', {
      name: 'Try again',
    }),
  ).toBeEnabled();
});

test('names closed actions outside the hidden desktop ballot when the last vote leaves', async () => {
  entries = [{ ...entries[0], inBallot: false, removedReason: 'closed' }];
  const { container } = show();
  await vi.waitFor(() =>
    expect(container.querySelector('.ballot-empty-notices')).toHaveTextContent(
      'left the ballot: the action is no longer open for voting',
    ),
  );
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
  const sign = await screen.findByRole('button', { name: 'Sign your votes' });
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
