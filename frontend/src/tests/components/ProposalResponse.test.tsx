import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderUi } from './ui/helpers';
import { ProposalResponse } from '@/components/proposals/ProposalResponse';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
import type { PollEligibility } from '@/lib/pollResponse';
const { get, post, signIn } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  signIn: vi.fn(async () => {}),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    requestSignIn: vi.fn(),
    isAuthenticated: true,
    accountInfo: {
      dRepInfo: { isDRep: true, dRepId: 'wallet-lie', votingPower: '999999' },
    },
  }),
}));
vi.mock('@/hooks/usePollGovtoolSignIn', () => ({
  usePollGovtoolSignIn: () => signIn,
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get, post } }));
const eligible: PollEligibility = {
  canComment: true,
  canRespond: true,
  canChange: false,
  canWithdraw: false,
  reason: null,
  reasonText: null,
  drepId: 'server-id',
  drepName: 'Server DRep',
  votingPowerAda: '42.123456',
  response: null,
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: '2',
  signing: { stakeKey: 'server-stake', drepId: 'server-id' },
};
let answer: PollEligibility;
beforeEach(() => {
  answer = { ...eligible };
  vi.clearAllMocks();
  get.mockImplementation(async () => ({ data: answer }));
  post.mockResolvedValue({ data: {} });
});
function mount(mechanism = 'drep-poll') {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.group.mechanism = { kind: mechanism } as never;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderUi(
    <QueryClientProvider client={client}>
      <ProposalResponse id="20" detail={detail} />
    </QueryClientProvider>,
  );
  return client;
}
async function review() {
  await screen.findByRole('button', { name: 'Review response' });
  fireEvent.click(
    screen.getByRole('radio', {
      name: 'Yes: include it in the next Cardano budget',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Review response' }));
}
test('wallet DRep claims never override the server holder answer or leak into the card', async () => {
  answer = {
    ...eligible,
    canRespond: false,
    drepId: null,
    reason: 'not_a_drep',
    reasonText: 'Server says holder',
  };
  mount();
  await screen.findByText('Server says holder');
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(screen.queryByText(/wallet-lie|999999/)).not.toBeInTheDocument();
});
test('only Publish writes, with the server poll and the choice, then invalidates public and private queries', async () => {
  const client = mount();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  await review();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Publish response' }));
  await screen.findByRole('heading', { name: 'Response published' });
  expect(post).toHaveBeenCalledExactlyOnceWith(
    '/actions-proposals/20/poll/votes',
    { data: { bd_poll_id: '2', vote_result: true } },
  );
  expect(invalidate.mock.calls.map(([arg]) => arg.queryKey[0])).toContain(
    'proposalPollTally',
  );
  expect(invalidate.mock.calls.map(([arg]) => arg.queryKey[0])).toContain(
    'getActionsProposalsKey',
  );
  expect(invalidate.mock.calls.map(([arg]) => arg.queryKey[0])).toContain(
    'proposalPollEligibility',
  );
});
test('a cycle closing after Review prevents the write and offers only the result', async () => {
  mount();
  await review();
  answer = { ...eligible, canRespond: false, reason: 'poll_closed' };
  fireEvent.click(screen.getByRole('button', { name: 'Publish response' }));
  await screen.findByRole('heading', { name: 'The poll has closed' });
  expect(post).not.toHaveBeenCalled();
});
test('changed server voting power requires a fresh review rather than silently publishing different terms', async () => {
  mount();
  await review();
  answer = { ...eligible, votingPowerAda: '7' };
  fireEvent.click(screen.getByRole('button', { name: 'Publish response' }));
  await screen.findByText(
    'Your eligibility or response details changed. Review the current details before continuing.',
  );
  expect(post).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog')).toHaveTextContent('7');
});
test.each([
  'committee',
  'dao-member-vote',
  'operating-group',
  'none-published',
])('no card, private query or dialog under %s', async (kind) => {
  mount(kind);
  await Promise.resolve();
  expect(get).not.toHaveBeenCalled();
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});
test('failed eligibility never falls back to wallet authority', async () => {
  get.mockRejectedValue(new Error('offline'));
  mount();
  await screen.findByText(/We could not verify/);
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});
