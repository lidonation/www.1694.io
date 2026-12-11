import { describe, expect, it } from 'vitest';
import { bech32 } from 'bech32';
import type { CommitteeEpochSnapshot } from '../common/committee-epoch.types';
import { projectCommitteeReview } from './committee-review';

const seat = (id: number, patch = {}) => ({
  coldCredential: `cold-${id}`,
  hotCredential: bech32.encode(
    'cc_hot',
    bech32.toWords(Buffer.concat([Buffer.of(2), Buffer.alloc(28, id)])),
  ),
  voterAliases: [`historical-${id}`],
  expirationEpoch: 1510,
  resigned: false,
  ...patch,
});
const members = [
  seat(1),
  seat(2),
  seat(3),
  seat(4, { hotCredential: null }),
  seat(5, { resigned: true }),
  seat(6, { expirationEpoch: 1509 }),
];
const snapshot: CommitteeEpochSnapshot = {
  epochNo: 1510,
  network: 'preview',
  source: 'fixture',
  complete: true,
  expectedMemberCount: members.length,
  confidence: 'normal',
  thresholdNumerator: 2,
  thresholdDenominator: 3,
  members,
};
const parameters = { protocol_major_ver: 10, committee_min_size: '3' };
const vote = (voter: string, choice: 'yes' | 'no' | 'abstain') => ({
  voter,
  vote: choice,
  epoch: 1509,
  counted: true,
  voted_at: '2026-01-02T03:04:05Z',
  anchor_url: 'https://example.org/rationale',
  anchor_hash: 'a'.repeat(64),
});

describe('committee action review', () => {
  it('retains the seated roster, projects chain votes only, and excludes abstentions and unauthorized seats from quorum', () => {
    const result = projectCommitteeReview(
      snapshot,
      'new_constitution',
      parameters,
      'cold-2',
      [
        { ...vote(members[0].hotCredential, 'no'), counted: false },
        vote(members[0].hotCredential, 'yes'),
        vote(members[1].hotCredential, 'abstain'),
        vote('historical-3', 'yes'),
        vote(members[4].hotCredential, 'no'),
        { ...vote(members[2].hotCredential, 'no'), epoch: 1511 },
      ],
      new Map([['cold-1', 'Member One']]),
    );
    expect(result.threshold).toEqual({
      kind: 'required',
      yesNeeded: 2,
      denominator: 2,
      quorum: 2 / 3,
    });
    expect(result.counts).toEqual({ yes: 1, no: 0, abstain: 1 });
    expect(
      result.members.map((row) => [row.credential, row.own, row.vote?.choice]),
    ).toEqual([
      ['cold-2', true, 'abstain'],
      ['cold-1', false, 'yes'],
      ['cold-3', false, undefined],
      ['cold-4', false, undefined],
    ]);
    expect(result.members[1]).toMatchObject({
      name: 'Member One',
      vote: {
        date: '2026-01-02T03:04:05.000Z',
        rationale: 'https://example.org/rationale',
      },
    });
  });

  it('distinguishes below-minimum, bootstrap, informational, and missing parameters', () => {
    const threshold = (type: string, params: Record<string, unknown> | null) =>
      projectCommitteeReview(snapshot, type, params, null, [], new Map())
        .threshold;
    expect(
      threshold('new_constitution', { ...parameters, committee_min_size: 4 }),
    ).toEqual({ kind: 'below-minimum', active: 3, minimum: 4 });
    expect(
      threshold('new_constitution', {
        protocol_major_ver: 9,
        committee_min_size: 4,
      }),
    ).toMatchObject({ kind: 'required', yesNeeded: 2, denominator: 3 });
    expect(threshold('info_action', null)).toEqual({ kind: 'not-required' });
    expect(threshold('new_constitution', null)).toEqual({
      kind: 'unavailable',
    });
  });
});
