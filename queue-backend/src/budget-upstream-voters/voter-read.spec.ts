import { bech32 } from 'bech32';
import { describe, expect, it } from 'vitest';
import { voterSchema } from '../budget-upstream/upstream.schemas';
import { projectVoter, selectVoters } from './voter-read';

const hex = 'a'.repeat(56);
const alias = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`22${hex}`, 'hex')),
);
const start = Date.parse('2026-01-01T10:00:00Z');
const previous = Date.parse('2026-01-01T11:00:00Z');

describe('Ekklesia voter projection', () => {
  it('selects only changed voters and coalesces legacy and CIP-129 identities', () => {
    const voters = [
      { userId: 'old', lastVoteAt: '2026-01-01T10:00:00Z' },
      { userId: 'quiet', lastVoteAt: '2026-01-01T11:00:00Z' },
      { userId: hex, lastVoteAt: '2026-01-01T11:01:00Z' },
      { userId: alias, lastVoteAt: '2026-01-01T11:02:00Z' },
      { userId: 'undated' },
    ];
    expect(selectVoters(voters, start, previous, false)).toEqual([alias]);
    expect(selectVoters(voters, start, previous, true)).toEqual([
      'old',
      'quiet',
      alias,
      'undated',
    ]);
  });

  it('preserves exact power and all three choices, while an empty response represents removal', () => {
    const proposal = {
      voteType: 'choice',
      voteOptions: [
        { id: 1, label: 'Yes' },
        { id: 2, label: 'No' },
      ],
    };
    const proposals = new Map(
      ['yes', 'no', 'abstain'].map((id) => [id, proposal]),
    );
    const detail = {
      userId: alias,
      votes: [
        {
          _id: 'ballot',
          status: 'open' as const,
          votingPower: '09007199254740993',
          proposals: [
            { proposalId: 'yes', vote: ['Yes' as const] },
            { proposalId: 'no', vote: ['No' as const] },
            { proposalId: 'abstain', vote: ['Abstain' as const] },
          ],
        },
      ],
    };
    expect(projectVoter(detail, hex, 'ballot', proposals)).toEqual({
      drepId: `hex:${hex}`,
      power: '9007199254740993',
      votes: [
        { proposalId: 'yes', options: [{ id: 1, label: 'Yes' }] },
        { proposalId: 'no', options: [{ id: 2, label: 'No' }] },
        {
          proposalId: 'abstain',
          options: [{ id: 'abstain', label: 'Abstain' }],
        },
      ],
    });
    expect(projectVoter(detail, hex, 'other-ballot', proposals).votes).toEqual(
      [],
    );
    expect(() =>
      projectVoter(detail, 'another-voter', 'ballot', proposals),
    ).toThrow(/identity/i);
    expect(() => projectVoter(detail, hex, 'ballot', new Map())).toThrow(
      /unknown proposal/i,
    );
  });

  it('reads the budget ballot from a voter who also voted in elections with candidate labels', () => {
    const proposal = {
      voteType: 'default',
      voteOptions: [
        { id: 1, label: 'Yes' },
        { id: -1, label: 'No' },
        { id: 'abstain', label: 'Abstain' },
      ],
    };
    const budget = {
      _id: '680d1b63565577986442d123',
      status: 'closed',
      votingPower: 7703022809848,
      proposals: [{ proposalId: 'p1', vote: ['No'] }],
    };
    // Observed 2026-12-18: committee elections share the voter record.
    const election = {
      _id: '6a3ff13334b52f591a6b4f3d',
      status: 'closed',
      votingPower: 7703022809848,
      proposals: [{ proposalId: 'e1', vote: ['Cardano Curia', 'Jack'] }],
    };
    const detail = voterSchema.parse({
      userId: hex,
      votes: [election, budget, { _id: 'poll', weighted: true }],
    });
    expect(
      projectVoter(detail, hex, budget._id, new Map([['p1', proposal]])),
    ).toEqual({
      drepId: `hex:${hex}`,
      power: '7703022809848',
      votes: [{ proposalId: 'p1', options: [{ id: -1, label: 'No' }] }],
    });
    // The budget ballot itself is still held to Yes, No and Abstain.
    const invalid = voterSchema.parse({
      userId: hex,
      votes: [{ ...budget, proposals: [{ proposalId: 'p1', vote: ['Jack'] }] }],
    });
    expect(() =>
      projectVoter(invalid, hex, budget._id, new Map([['p1', proposal]])),
    ).toThrow();
    expect(() =>
      voterSchema.parse({ userId: hex, votes: [{ status: 'closed' }] }),
    ).toThrow();
  });
});
