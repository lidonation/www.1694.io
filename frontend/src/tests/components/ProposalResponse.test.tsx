import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from '@tanstack/react-query';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { ProposalResponse } from '@/components/proposals/ProposalResponse';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
import type { PollEligibility } from '@/lib/pollResponse';
const { get, post, put, del, signIn } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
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
vi.mock('@/services/axiosInstance', () => ({
  default: { get, post, put, delete: del },
}));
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
test('the response card and its review dialog pass axe', async () => {
  mount();
  await screen.findByRole('button', { name: 'Review response' });
  await expectNoAxeViolations(document.body);
  await review();
  await screen.findByRole('dialog');
  await expectNoAxeViolations(document.body);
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

const responded: PollEligibility = {
  ...eligible,
  canRespond: false,
  canChange: true,
  canWithdraw: true,
  reason: 'already_responded',
  response: { id: '10', vote_result: true },
};
async function reviewChange() {
  await screen.findByRole('button', { name: 'Change my response' });
  fireEvent.click(screen.getByRole('button', { name: 'Change my response' }));
  fireEvent.click(screen.getByRole('radio', { name: 'No: do not include it' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review change' }));
}
test('change rechecks the owned response and sends only choice to PUT; refreshes tally and list', async () => {
  answer = { ...responded };
  put.mockImplementation(async () => {
    answer = { ...responded, response: { id: '10', vote_result: false } };
    return { data: {} };
  });
  const client = mount();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  await reviewChange();
  expect(put).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
  await screen.findByRole('heading', { name: 'Response changed' });
  expect(put).toHaveBeenCalledExactlyOnceWith(
    '/actions-proposals/20/poll/votes',
    { data: { vote_result: false } },
  );
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['proposalPollTally'] });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['getActionsProposalsKey'],
  });
});
test('another response or revoked capability between review and publish never writes', async () => {
  answer = { ...responded };
  mount();
  await reviewChange();
  answer = {
    ...responded,
    canChange: false,
    response: { id: '11', vote_result: false },
  };
  fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(put).not.toHaveBeenCalled();
});
test('withdrawal purges cached response/choice and rereads participation, then supports a fresh response', async () => {
  answer = { ...responded };
  del.mockImplementation(async () => {
    answer = { ...eligible };
    return { data: {} };
  });
  const client = mount();
  client.setQueryData(['getUserProposalVoteKey', 'server-id', '2'], {
    id: '10',
    vote_result: true,
  });
  await screen.findByRole('button', { name: 'Withdraw my response' });
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw my response' }));
  expect(del).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw response' }));
  await screen.findByRole('heading', { name: 'Response withdrawn' });
  expect(del).toHaveBeenCalledExactlyOnceWith(
    '/actions-proposals/20/poll/votes',
  );
  expect(
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
    ),
  ).not.toContain('"id":"10"');
  fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
  await screen.findByRole('button', { name: 'Review response' });
  fireEvent.click(
    screen.getByRole('radio', {
      name: 'Yes: include it in the next Cardano budget',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Review response' }));
  expect(
    screen.getByRole('heading', { name: 'Publish your poll response' }),
  ).toBeVisible();
});
test('withdrawn upstream response remains historical, never counts as current participation', async () => {
  answer = {
    ...eligible,
    response: { id: '10', vote_result: true, withdrawn: true },
  };
  mount();
  await screen.findByRole('button', { name: 'Review response' });
  expect(
    screen.queryByRole('button', { name: 'Change my response' }),
  ).not.toBeInTheDocument();
});

test('a rejected withdrawal followed by an unavailable empty private read is not mistaken for deletion', async () => {
  answer = { ...responded };
  del.mockImplementation(async () => {
    answer = {
      ...eligible,
      canRespond: false,
      reason: 'govtool_sign_in_needed',
      drepId: null,
      pollId: null,
    };
    throw { isAxiosError: true, response: { status: 401 } };
  });
  mount();
  await screen.findByRole('button', { name: 'Withdraw my response' });
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw my response' }));
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw response' }));
  await screen.findByRole('heading', { name: 'GovTool sign-in ended' });
  expect(
    screen.queryByRole('heading', { name: 'Response withdrawn' }),
  ).not.toBeInTheDocument();
});

test('withdrawal rereads the public tally and poll once each, not twice', async () => {
  answer = { ...responded };
  del.mockImplementation(async () => {
    answer = { ...eligible };
    return { data: {} };
  });
  const client = mount();
  const tally = vi.fn(async () => ({ proposalId: '20' }));
  const poll = vi.fn(async () => ({ id: '2' }));
  const observers = [
    new QueryObserver(client, {
      queryKey: ['proposalPollTally', '20'],
      queryFn: tally,
    }).subscribe(() => {}),
    new QueryObserver(client, {
      queryKey: ['getActionProposalPollKey', '20'],
      queryFn: poll,
    }).subscribe(() => {}),
  ];
  await waitFor(() => expect(tally).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(poll).toHaveBeenCalledTimes(1));
  await screen.findByRole('button', { name: 'Withdraw my response' });
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw my response' }));
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw response' }));
  await screen.findByRole('heading', { name: 'Response withdrawn' });
  expect(tally).toHaveBeenCalledTimes(2);
  expect(poll).toHaveBeenCalledTimes(2);
  observers.forEach((unsubscribe) => unsubscribe());
});
test('a proposal decided by a closed Ekklesia ballot takes no 1694 response', () => {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.upstreamPoll = {
    yesShare: 75.04,
    responses: 104,
    state: 'certified',
    certifiedAt: '2026-06-20T00:00:00.000Z',
  };
  const { container } = renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalResponse id="20" detail={detail} />
    </QueryClientProvider>,
  );
  expect(container).toBeEmptyDOMElement();
  expect(get).not.toHaveBeenCalled();
});
