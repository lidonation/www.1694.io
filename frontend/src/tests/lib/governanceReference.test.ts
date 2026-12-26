import { expect, test } from 'vitest';
import {
  actionAnchorId,
  drepVoteReference,
  rationaleFileUrl,
  rationaleText,
  referenceStatus,
  referenceStatusLabel,
  referenceType,
  referenceVote,
  shortenActionId,
  timelineVoteReference,
  votesTabActionHref,
} from '@/lib/governanceReference';
import type { DRepGovActionVote } from '../../../types/drep-votes';

const hash = 'ab'.repeat(32);

test.each([
  ['Yes', 'yes'],
  ['no', 'no'],
  ['ABSTAIN', 'abstain'],
  ['Did not vote', 'notVoted'],
  [null, 'notVoted'],
  ['something else', 'notVoted'],
])(
  'vote %s reads as %s and a missing vote is never an abstention',
  (raw, vote) => {
    expect(referenceVote(raw)).toBe(vote);
  },
);

test.each([
  ['counted_abstain', 'countedAbstain'],
  ['counted_yes', 'countedYes'],
  ['counted_no', 'countedNo'],
])(
  'the API counted choice %s reads as %s, never as a missed vote',
  (raw, vote) => {
    expect(referenceVote(raw)).toBe(vote);
    expect(referenceVote(raw, null)).toBe(vote);
  },
);

test('only the automatic abstain option is counted as Abstain', () => {
  expect(referenceVote('Abstain', 'drep_always_abstain')).toBe(
    'countedAbstain',
  );
  expect(referenceVote(null, 'drep_always_abstain')).toBe('countedAbstain');
  expect(referenceVote('Abstain', 'drep1abc')).toBe('abstain');
});

test.each([
  ['treasury_withdrawals', 'treasury_withdrawals'],
  ['TreasuryWithdrawals', 'treasury_withdrawals'],
  ['ParameterChange', 'parameter_change'],
  ['HardForkInitiation', 'hard_fork_initiation'],
  ['NewCommittee', 'new_committee'],
  ['UpdateCommittee', 'new_committee'],
  ['NewConstitution', 'new_constitution'],
  ['NoConfidence', 'no_confidence'],
  ['Info Action', 'info_action'],
  ['mystery', 'unknown'],
  ['constructor', 'unknown'],
  ['', 'unknown'],
  [null, 'unknown'],
])('type %s reads as %s', (raw, type) => {
  expect(referenceType(raw)).toBe(type);
});

test('an unrecognised status is unknown, never blank', () => {
  expect(referenceStatus('enacted')).toBe('enacted');
  expect(referenceStatus('active')).toBe('unknown');
  expect(referenceStatus(null)).toBe('unknown');
});

test.each([
  ['voting', 'status.votingOpen'],
  ['voting_open', 'status.votingOpen'],
  ['expired', 'status.expired'],
  ['enacted', 'status.enacted'],
  ['active', 'status.unknown'],
  [null, 'status.unknown'],
])(
  'API status %s without a closing epoch reads as %s, never the epoch message',
  (raw, key) => {
    expect(referenceStatusLabel(raw)).toBe(key);
  },
);

test('IDs are shortened for display only when long', () => {
  expect(shortenActionId('short')).toBe('short');
  const id = `gov_action1${'q'.repeat(50)}xyz12`;
  expect(shortenActionId(id)).toBe(`${id.slice(0, 23)}…${id.slice(-10)}`);
});

test('the Votes tab link addresses the action by its anchor', () => {
  expect(actionAnchorId('gov_action1abc')).toBe('action-gov_action1abc');
  expect(votesTabActionHref('drep1xyz', 'gov_action1abc')).toBe(
    '/dreps/drep1xyz/votes?action=gov_action1abc#action-gov_action1abc',
  );
  expect(votesTabActionHref('drep1xyz', 'ab#0')).toBe(
    '/dreps/drep1xyz/votes?action=ab%230#action-ab%230',
  );
});

const votesRow = (fields: Partial<DRepGovActionVote>) =>
  ({
    proposal_tx_hash: hash,
    gov_action_proposal_index: 2,
    gov_action_proposal_id: `${hash}#2`,
    vote: 'Yes',
    time_voted: '2026-11-01T10:00:00Z',
    epoch_no: 590,
    rationale: null,
    type: 'info_action',
    status: 'voting_open',
    expiration_epoch: 600,
    vote_tx_hash: 'cd'.repeat(32),
    proposal: { title: 'A title', txHash: hash },
    ...fields,
  }) as DRepGovActionVote;

test('a Votes row becomes a reference with a canonical bech32 ID', () => {
  const reference = drepVoteReference(votesRow({}));
  expect(reference.id).toMatch(/^gov_action1[a-z0-9]+$/);
  expect(reference).toMatchObject({
    found: true,
    vote: 'yes',
    type: 'info_action',
    status: 'voting_open',
    openUntilEpoch: 600,
    title: 'A title',
    votedAt: '2026-11-01T10:00:00Z',
    votedEpoch: 590,
    link: { txHash: hash, index: 2 },
  });
});

test('a row without readable metadata, type or status keeps its vote and ID', () => {
  const reference = drepVoteReference(
    votesRow({
      type: null,
      governance_type: null,
      status: 'unknown',
      proposal: { title: '  ', txHash: hash } as DRepGovActionVote['proposal'],
    }),
  );
  expect(reference).toMatchObject({
    title: null,
    type: 'unknown',
    status: 'unknown',
    vote: 'yes',
    found: true,
  });
  expect(reference.id).toMatch(/^gov_action1/);
});

test('a not-voted row carries no date and no rationale', () => {
  const reference = drepVoteReference(
    votesRow({
      vote: 'Did not vote',
      time_voted: '2026-11-01T10:00:00Z',
      rationale: { url: 'ipfs://x', hash: 'h' },
    }),
  );
  expect(reference).toMatchObject({
    vote: 'notVoted',
    votedAt: null,
    votedEpoch: null,
    rationale: null,
  });
});

test('a timeline vote derives its status from the epochs and the current epoch', () => {
  const item = {
    gov_action_proposal_id: hash,
    gov_action_proposal_index: '1',
    vote: 'No',
    time_voted: '2026-11-01T10:00:00Z',
    voting_epoch: 590,
    expiration_epoch: 600,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    proposal: { title: 'T', type: 'ParameterChange', txHash: hash },
    txHash: 'cd'.repeat(32),
  };
  expect(timelineVoteReference(item, 595)).toMatchObject({
    vote: 'no',
    type: 'parameter_change',
    status: 'voting_open',
    openUntilEpoch: 600,
    votedEpoch: 590,
    voteTxHash: 'cd'.repeat(32),
    found: true,
  });
  expect(timelineVoteReference(item, 601).status).toBe('expired');
  expect(timelineVoteReference(item, null).status).toBe('unknown');
  expect(
    timelineVoteReference({ ...item, enacted_epoch: 598 }, 601).status,
  ).toBe('enacted');
});

test('a vote whose action the source does not have is not found, with the ID it names', () => {
  const reference = timelineVoteReference(
    {
      gov_action_proposal_id: `${hash}#0`,
      proposal_tx_hash: null,
      vote: 'Yes',
      vote_tx_hash: 'cd'.repeat(32),
      time_voted: null,
    },
    595,
  );
  expect(reference).toMatchObject({
    found: false,
    votedAt: null,
    voteTxHash: 'cd'.repeat(32),
    vote: 'yes',
  });
  expect(reference.id).toMatch(/^gov_action1/);
});

test('an ID that cannot be parsed is kept as written', () => {
  expect(
    timelineVoteReference({ gov_action_proposal_id: 'opaque', vote: 'Yes' }, 1)
      .id,
  ).toBe('opaque');
});

test('rationale text is the author comment, with escaped line breaks restored', () => {
  expect(rationaleText({ body: { comment: 'a\\nb' } })).toBe('a\nb');
  expect(rationaleText({ body: 'plain' })).toBe('plain');
  expect(rationaleText({ body: { comment: { '@value': 'typed' } } })).toBe(
    'typed',
  );
  expect(rationaleText({ body: { comment: ' ', rationale: 'next' } })).toBe(
    'next',
  );
  expect(rationaleText({ body: { other: 1 } })).toBeNull();
  expect(rationaleText(undefined)).toBeNull();
});

test('a CIP-136 rationale is all its parts, in the order of the standard', () => {
  expect(
    rationaleText({
      body: {
        govActionId: 'gov_action1abc',
        conclusion: 'So yes.',
        rationaleStatement: 'Because.\\nReally.',
        summary: 'In short.',
        precedentDiscussion: '',
        internalVote: { constitutional: 1 },
        references: [],
      },
    }),
  ).toBe('In short.\n\nBecause.\nReally.\n\nSo yes.');
});

test('a rationale file opens over https, through the gateway for ipfs', () => {
  expect(rationaleFileUrl('https://a.example/r.json', '')).toBe(
    'https://a.example/r.json',
  );
  expect(rationaleFileUrl('ipfs://bafy/r.json', 'https://gw.example/')).toBe(
    'https://gw.example/ipfs/bafy/r.json',
  );
  expect(rationaleFileUrl('ipfs://bafy', '')).toBeNull();
  expect(rationaleFileUrl('javascript:alert(1)', '')).toBeNull();
  expect(rationaleFileUrl('https://user:pw@a.example', '')).toBeNull();
});

test('canonical timeline payload retains its epoch and missing-action vote transaction', () => {
  const reference = timelineVoteReference(
    {
      gov_action_proposal_id: `${hash}#2`,
      proposal: { txHash: null, title: null },
      txHash: 'cd'.repeat(32),
      epochNo: 590,
      vote: 'Yes',
    },
    595,
  );
  expect(reference).toMatchObject({
    found: false,
    votedEpoch: 590,
    voteTxHash: 'cd'.repeat(32),
  });
});

test('JSON-LD rationale value objects retain the authored text', () => {
  expect(
    rationaleText({
      body: { comment: { '@value': 'Because it helps.', '@language': 'en' } },
    }),
  ).toBe('Because it helps.');
});
