import { bech32 } from 'bech32';
import { describe, expect, it } from 'vitest';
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
});
