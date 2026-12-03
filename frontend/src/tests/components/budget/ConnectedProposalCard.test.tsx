import { profileLookupId } from '@/lib/profileRoute';
import { screen } from '@testing-library/react';
import { expect, test, vi, beforeEach } from 'vitest';
import { bech32 } from 'bech32';
import { ConnectedProposalCard } from '@/components/budget/ConnectedProposalCard';
import type {
  CycleProposal,
  ProposalCardContext,
} from '@/services/requests/getActionsProposals';
import { renderUi } from '../ui/helpers';

let authenticated = true;
const hash = 'a'.repeat(56);
let drep = hash;
let data: {
  proposalId: string;
  state: 'live' | 'final' | 'pending';
  yes: { count: number; sharePercent: string | null };
  no: { count: number; sharePercent: string | null };
  responders: { drepId: string; vote: boolean; withdrawn?: boolean }[];
};
let fetching = false;
let error = false;
const useTally = vi.fn();
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: authenticated,
    accountInfo: { dRepInfo: { isDRep: true, dRepId: drep } },
  }),
}));
vi.mock('@/hooks/usePollEligibility', () => ({
  usePollEligibility: (id: string) => ({
    isFetching: fetching,
    isError: error,
    data:
      id && authenticated && drep
        ? {
            drepId: drep,
            canRespond: true,
            response: data?.responders.find(
              (row) =>
                !row.withdrawn &&
                profileLookupId(row.drepId) === profileLookupId(drep),
            )
              ? {
                  vote_result: data.responders.find(
                    (row) =>
                      !row.withdrawn &&
                      profileLookupId(row.drepId) === profileLookupId(drep),
                  ).vote,
                }
              : null,
          }
        : undefined,
  }),
}));
vi.mock('@/hooks/useProposalPollTally', () => ({
  useProposalPollTally: (id: string) => {
    useTally(id);
    return { data, isFetching: fetching, isError: error };
  },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/cardano-governance-proposals',
}));
const context: ProposalCardContext = {
  groupName: 'Intersect',
  cycleLabel: 'Sample open',
  cycleState: 'open',
  mechanism: 'drep-poll',
  hasAwardReports: false,
  programmeRecord: null,
};
const missing = {
  availability: 'not imported' as const,
  reason: 'No fixture amount',
};
const proposal: CycleProposal = {
  id: '123',
  kind: 'proposal',
  group: 'intersect',
  cycle: 'sample',
  title: 'Sample',
  vendor: null,
  status: {
    key: 'sample',
    label: 'Submitted',
    mark: 'reported',
    note: 'Sample',
  },
  action: null,
  requested: missing,
  awarded: missing,
  paid: missing,
  recipientAddress: null,
  distributionTransaction: null,
  poll: { yesShare: 75, responses: 2 },
};
beforeEach(() => {
  authenticated = true;
  fetching = false;
  error = false;
  drep = hash;
  useTally.mockClear();
  data = {
    proposalId: '123',
    state: 'live',
    yes: { count: 1, sharePercent: '77' },
    no: { count: 1, sharePercent: '23' },
    responders: [
      {
        drepId: bech32.encode(
          'drep',
          bech32.toWords(Buffer.from('22' + hash, 'hex')),
          120,
        ),
        vote: true,
      },
    ],
  };
});
test('loads the authoritative tally only for the matching mechanism and an imported poll', () => {
  const first = renderUi(
    <ConnectedProposalCard proposal={proposal} context={context} />,
  );
  expect(useTally).toHaveBeenLastCalledWith('123');
  expect(screen.getByText('Yes 77%')).toBeVisible();
  first.unmount();
  renderUi(
    <ConnectedProposalCard
      proposal={proposal}
      context={{ ...context, mechanism: 'committee' }}
    />,
  );
  expect(useTally).toHaveBeenLastCalledWith(undefined);
  expect(screen.queryByTestId('poll-result')).toBeNull();
});
test('CIP-129 and hex identify the same signed-in DRep, while script credentials do not', () => {
  const first = renderUi(
    <ConnectedProposalCard proposal={proposal} context={context} />,
  );
  expect(screen.getByText('You responded Yes')).toBeVisible();
  first.unmount();
  drep = bech32.encode(
    'drep_script',
    bech32.toWords(Buffer.from(hash, 'hex')),
    120,
  );
  renderUi(<ConnectedProposalCard proposal={proposal} context={context} />);
  expect(screen.getByText('You have not responded')).toBeVisible();
});
test('a withdrawn response and a fresh empty response set never retain Yes', () => {
  data.responders[0].withdrawn = true;
  const first = renderUi(
    <ConnectedProposalCard proposal={proposal} context={context} />,
  );
  expect(screen.getByText('You have not responded')).toBeVisible();
  first.unmount();
  data.responders = [];
  renderUi(<ConnectedProposalCard proposal={proposal} context={context} />);
  expect(screen.getByText('You have not responded')).toBeVisible();
});
test.each(['signed-out', 'fetching', 'error', 'other-proposal'])(
  'no personal assertion for %s data',
  (state) => {
    if (state === 'signed-out') authenticated = false;
    if (state === 'fetching') fetching = true;
    if (state === 'error') error = true;
    if (state === 'other-proposal') data.proposalId = 'other';
    renderUi(<ConnectedProposalCard proposal={proposal} context={context} />);
    expect(
      screen.queryByText(/You responded|You have not responded/),
    ).toBeNull();
  },
);

test('chain IDs never enter the numeric provider API without an explicit imported mapping', () => {
  const chainProposal = { ...proposal, id: 'a'.repeat(64) + '#0' };
  const first = renderUi(
    <ConnectedProposalCard
      proposal={chainProposal}
      context={{ ...context, cycleState: 'closed' }}
    />,
  );
  expect(useTally).toHaveBeenLastCalledWith(undefined);
  expect(screen.getByText('Final shares pending')).toBeVisible();
  first.unmount();
  renderUi(
    <ConnectedProposalCard
      proposal={{
        ...chainProposal,
        poll: { ...proposal.poll!, proposalId: '123' },
      }}
      context={context}
    />,
  );
  expect(useTally).toHaveBeenLastCalledWith('123');
  expect(screen.getByText('Yes 77%')).toBeVisible();
});
test('a failed final tally read is unavailable, not a pending snapshot', () => {
  error = true;
  renderUi(
    <ConnectedProposalCard
      proposal={proposal}
      context={{ ...context, cycleState: 'closed' }}
    />,
  );
  expect(screen.getByText('Poll shares unavailable')).toBeVisible();
  expect(screen.queryByText('Final shares pending')).toBeNull();
});

test('cycle snapshot pending never manufactures a response count for a proposal with no imported poll', () => {
  renderUi(
    <ConnectedProposalCard
      proposal={{ ...proposal, poll: null }}
      context={{ ...context, cycleState: 'closed' }}
      snapshotPending
    />,
  );
  expect(screen.queryByTestId('poll-result')).toBeNull();
});
