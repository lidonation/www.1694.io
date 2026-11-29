import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { expect, test, vi } from 'vitest';
import { TimelineVoteCard } from '@/components/dreps/TimelineVoteCard';
import { ImpactVoteCard } from '@/components/voters/ImpactVoteCard';
import type { VoterGovActions } from '../../../types/api';
import type { DrepVote } from '../../../types/timeline';
import { renderUi } from './ui/helpers';

const modal = vi.hoisted(() => vi.fn(() => null));
vi.mock('next/navigation', () => ({
  useParams: () => ({ drepid: 'drep1route' }),
}));

vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ latestEpoch: 595 }),
}));
vi.mock('@/components/molecules/VoteRationaleModal', () => ({
  VoteRationaleModal: modal,
}));

const hash = 'ab'.repeat(32);
const show = (ui: ReactElement) =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>,
  );

const vote = (fields: Partial<DrepVote> = {}) =>
  ({
    id: 7,
    type: 'voting_activity',
    view: 'drep1xyz',
    gov_action_proposal_id: hash,
    gov_action_proposal_index: '0',
    vote: 'Yes',
    time_voted: '2026-11-01T10:00:00Z',
    voting_epoch: 590,
    expiration_epoch: 600,
    vote_rationale: '',
    proposal: { title: 'Fund the thing', type: 'InfoAction' },
    ...fields,
  }) as DrepVote;

test('a timeline vote is the compact card, at the anchor the timeline scrolls to', () => {
  const { container } = show(<TimelineVoteCard item={vote()} />);
  expect(container.querySelector('#vote-7 article')).toBeInTheDocument();
  expect(screen.getByText('Voted Yes')).toBeInTheDocument();
  expect(screen.getByText('Voting open until epoch 600')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Rationale and tally' }),
  ).toHaveAttribute('href', expect.stringContaining('/dreps/drep1xyz/votes'));
  expect(screen.queryByRole('button', { name: 'Add rationale' })).toBeNull();
});

test.each([
  ['an open vote without a rationale', {}, true],
  ['a vote that has a rationale', { vote_rationale: 'ipfs://x' }, false],
  ['an action that has closed', { expiration_epoch: 594 }, false],
])(
  'the owner is offered Add rationale only on %s',
  (_case, fields, offered) => {
    show(<TimelineVoteCard item={vote(fields)} isVoteOwner />);
    expect(
      screen.queryAllByRole('button', { name: 'Add rationale' }),
    ).toHaveLength(offered ? 1 : 0);
  },
);

test('an Impact vote names and links the DRep and does not repeat the rationale', () => {
  const { container } = show(
    <ImpactVoteCard
      action={
        {
          ...vote(),
          drep_name: 'Ada DRep',
          votingBodies: ['spo'],
          tallies: [
            {
              body: 'spo',
              yesPercentage: 58.4,
              noPercentage: 41.6,
              threshold: null,
            },
          ],
          tallyState: 'final',
          proposal_tx_hash: hash,
          epoch_no: 590,
        } as unknown as VoterGovActions['data'][number]
      }
    />,
  );
  expect(screen.getByRole('link', { name: 'Ada DRep' })).toHaveAttribute(
    'href',
    '/dreps/drep1xyz',
  );
  expect(screen.getByText('While delegated to Ada DRep')).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Final tally' })).toHaveTextContent(
    '58.4% Yes · 41.6% No · no threshold for info actions',
  );
  expect(container.querySelector('article')).not.toHaveAttribute('id');
  expect(screen.queryByText('No rationale published.')).toBeNull();
  expect(screen.queryByText('Rationale')).toBeNull();
  expect(
    screen.getByRole('link', { name: /^View on GovTool/ }),
  ).toBeInTheDocument();
});

const canonicalVote = (fields = {}) => ({
  id: 'vote-42',
  type: 'voting_activity',
  epochNo: 590,
  txHash: 'cd'.repeat(32),
  time_voted: '2026-11-01T10:00:00Z',
  vote: 'Yes',
  gov_action_proposal_id: `${hash}#2`,
  proposal: { title: 'A canonical vote', txHash: hash, type: 'InfoAction' },
  expiration_epoch: 600,
  rationale: null,
  ...fields,
});

test('canonical timeline response uses the profile route and retains its event anchor', () => {
  const { container } = show(<TimelineVoteCard item={canonicalVote()} />);
  expect(container.querySelector('#vote-42 article')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Rationale and tally' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/dreps/drep1route/votes?'),
  );
});

test('canonical rationale anchors suppress the add-rationale action', () => {
  show(
    <TimelineVoteCard
      item={canonicalVote({
        rationale: { url: 'https://example.org/r.json', hash: 'abc' },
      })}
      isVoteOwner
    />,
  );
  expect(screen.queryByRole('button', { name: 'Add rationale' })).toBeNull();
});

test('rationale editing receives the exact action transaction, index and route owner', () => {
  show(<TimelineVoteCard item={canonicalVote()} isVoteOwner />);
  fireEvent.click(screen.getByRole('button', { name: 'Add rationale' }));
  expect(modal).toHaveBeenLastCalledWith(
    expect.objectContaining({
      open: true,
      extraData: expect.objectContaining({
        voteTxHash: hash,
        voteTxIndex: 2,
        voterId: 'drep1route',
        vote: 'Yes',
      }),
    }),
    undefined,
  );
});
