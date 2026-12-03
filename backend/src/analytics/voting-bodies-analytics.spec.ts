import { describe, expect, it } from 'vitest';
import { calculateTally } from '../governance/governance-tally';
import type {
  TallyAction,
  TallyContext,
  TallyVote,
} from '../common/governance-tally.types';
import { actionTurnout } from '../miscellaneous/directory-metrics';
import {
  bodyPoint,
  bodyAverages,
  committeePoint,
} from './voting-bodies-analytics';

const context: TallyContext = {
  epoch: 100,
  parameters: {
    epoch: 100,
    protocol_major_ver: 10,
    committee_min_size: 2,
    dvt_treasury_withdrawal: 0.67,
  },
  committeeConfidence: 'normal',
  committeeThreshold: 2 / 3,
  committeeMembers: [
    { voter: 'cold-a', voterAliases: ['hot-a', 'old-hot-a'], eligible: true },
    { voter: 'cold-b', voterAliases: ['hot-b'], eligible: true },
    { voter: 'expired', voterAliases: ['expired-hot'], eligible: false },
  ],
  drepDistribution: null,
  poolDistribution: [{ voter: 'pool', stakeLovelace: '1000', active: true }],
};
const action = (
  type = 'info_action',
  id = 'a',
): TallyAction & { closed_epoch: number } => ({
  id,
  governance_type: type,
  ratified_epoch: 100,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  closed_epoch: 100,
});
const vote = (
  voter: string,
  choice: string,
  role = 'constitutional_committee',
  power: string | null = null,
): TallyVote => ({
  voter,
  vote: choice,
  voter_role: role,
  voting_power_lovelace: power,
  vote_epoch: 100,
});
function points(
  a = action(),
  votes: TallyVote[] = [],
  turnout: number | null = 50,
  ctx = context,
) {
  const tally = calculateTally(a, votes, ctx, true);
  return tally.tallies.map((t) =>
    bodyPoint(a, t, tally.committeeDidNotVote ?? null, ctx.poolDistribution, {
      actionId: a.id,
      closedEpoch: a.closed_epoch,
      percentage: turnout,
      denominator: 'epoch_snapshot',
    }),
  );
}

describe('voting bodies arithmetic', () => {
  it('keeps all canonical action types visible during an empty period without zero vote shares', () => {
    const rows = bodyAverages([], []);
    expect(new Set(rows.map((r) => r.type)).size).toBe(7);
    expect(
      rows.every(
        (r) => r.closedActions === 0 && r.yes === null && r.turnout === null,
      ),
    ).toBe(true);
    expect(
      rows.filter((r) => r.type === 'treasury_withdrawals').map((r) => r.body),
    ).toEqual(['drep', 'committee']);
  });

  it('uses the single tally eligibility table, including security parameters', () => {
    expect(points().map((p) => p.body)).toEqual(['drep', 'spo', 'committee']);
    expect(points(action('treasury_withdrawals')).map((p) => p.body)).toEqual([
      'drep',
      'committee',
    ]);
    expect(
      points({
        ...action('parameter_change'),
        governance_description: { committee_min_size: 5 },
      }).map((p) => p.body),
    ).toEqual(['drep', 'committee']);
    expect(
      points({
        ...action('parameter_change'),
        governance_description: { max_tx_size: 100 },
      }).map((p) => p.body),
    ).toEqual(['drep', 'spo', 'committee']);
  });
  it('counts explicit committee votes by eligible seats and excludes non-voters from cast shares', () => {
    const p = points(action(), [
      vote('old-hot-a', 'yes'),
      vote('expired-hot', 'no'),
    ]).find((p) => p.body === 'committee');
    expect(p).toMatchObject({ yes: 100, no: 0, abstain: 0, turnout: 50 });
    const no = points(action(), [vote('hot-a', 'no')]).find(
      (p) => p.body === 'committee',
    );
    expect(no).toMatchObject({ yes: 0, no: 100, abstain: 0, turnout: 50 });
  });
  it('preserves true zero turnout but does not invent a cast distribution when nobody voted', () => {
    expect(points().find((p) => p.body === 'committee')).toMatchObject({
      yes: null,
      no: null,
      abstain: null,
      turnout: 0,
    });
  });
  it('uses exact vote power, never ledger No including non-voters', () => {
    const p = points(action(), [
      vote('one', 'yes', 'drep', '9007199254740993'),
      vote('two', 'abstain', 'drep', '9007199254740993'),
    ])[0];
    expect(p).toMatchObject({ yes: 50, no: 0, abstain: 50, turnout: 50 });
    expect(points(action(), [vote('one', 'yes', 'drep')])[0].yes).toBeNull();
  });
  it('passes through the exact shared DRep turnout result', () => {
    const [drep] = actionTurnout(
      [{ id: 'a', closed_epoch: 100 }],
      [
        {
          proposal_id: 'a',
          voter: 'one',
          hex: null,
          voting_power_lovelace: '25',
        },
      ],
      [
        {
          drep_id: 'one',
          hex: null,
          amount_lovelace: '100',
          active: true,
          snapshot_epoch_no: 100,
          snapshotted_at: null,
        },
      ],
      [],
      95,
    );
    expect(
      bodyPoint(
        action(),
        calculateTally(action(), [], context).tallies[0],
        null,
        null,
        drep,
      ).turnout,
    ).toBe(25);
  });
  it('requires complete pool snapshots; zero turnout is only known with a denominator', () => {
    const t = calculateTally(action(), [], context).tallies[1];
    expect(bodyPoint(action(), t, null, null, undefined)).toMatchObject({
      turnout: null,
    });
    expect(bodyPoint(action(), t, null, null, undefined).reasons).toContain(
      'complete_pool_snapshot_unavailable',
    );
    expect(
      bodyPoint(action(), t, null, context.poolDistribution, undefined).turnout,
    ).toBe(0);
  });
  it('averages each action once, not its voting power; counts eligible, voted and closed separately', () => {
    const a = action('parameter_change', 'a');
    a.governance_description = { max_tx_size: 1 };
    const b = { ...a, id: 'b' };
    const c = {
      ...a,
      id: 'c',
      governance_description: { committee_min_size: 5 },
    };
    const data = [
      ...points(a, [vote('one', 'yes', 'spo', '1')]),
      ...points(b, [vote('two', 'no', 'spo', '999')]),
      ...points(c),
    ];
    const avg = bodyAverages([a, b, c], data).find((p) => p.body === 'spo');
    expect(avg).toMatchObject({
      yes: 50,
      no: 50,
      abstain: 0,
      closedActions: 3,
      eligibleActions: 2,
      votedActions: 2,
      sharesRecorded: 2,
    });
  });
  it('does not silently average away missing evidence', () => {
    const a = points(action(), [vote('one', 'yes', 'drep', '10')])[0];
    const b = {
      ...a,
      actionId: 'b',
      yes: null,
      no: null,
      abstain: null,
      turnout: null,
    };
    expect(
      bodyAverages([action(), action('info_action', 'b')], [a, b])[0],
    ).toMatchObject({
      yes: null,
      turnout: null,
      sharesRecorded: 1,
      turnoutRecorded: 1,
    });
  });
  it('reports committee membership, terms, minimum and canonical threshold without fabricating a name', () => {
    const snapshot = {
      network: 'preview',
      epochNo: 100,
      source: 'fixture',
      complete: true,
      expectedMemberCount: 3,
      confidence: 'normal',
      thresholdNumerator: 2,
      thresholdDenominator: 3,
      members: [
        {
          coldCredential: 'cold-a',
          hotCredential: 'hot-a',
          voterAliases: ['hot-a'],
          expirationEpoch: 110,
          resigned: false,
        },
        {
          coldCredential: 'cold-b',
          hotCredential: 'hot-b',
          voterAliases: ['hot-b'],
          expirationEpoch: 105,
          resigned: false,
        },
        {
          coldCredential: 'expired',
          hotCredential: 'expired-hot',
          voterAliases: ['expired-hot'],
          expirationEpoch: 99,
          resigned: false,
        },
      ],
    };
    const p = committeePoint(100, snapshot, 'preview', context.parameters);
    expect(p).toMatchObject({
      seated: 2,
      minimumSize: 2,
      threshold: (2 / 3) * 100,
    });
    expect(p.members).toEqual([
      { coldCredential: 'cold-b', termEnd: 105 },
      { coldCredential: 'cold-a', termEnd: 110 },
    ]);
    expect(
      committeePoint(
        100,
        { ...snapshot, complete: false },
        'preview',
        context.parameters,
      ).seated,
    ).toBeNull();
  });
  it('reads the Blockfrost string committee minimum size and rejects malformed values', () => {
    const at = (min: unknown) =>
      committeePoint(100, undefined, 'preview', {
        ...context.parameters,
        committee_min_size: min,
      });
    expect(at('7')).toMatchObject({ minimumSize: 7 });
    expect(at('7').reasons).not.toContain('committee_minimum_size_unavailable');
    for (const bad of ['-1', '7.5', '', null]) {
      expect(at(bad).minimumSize).toBeNull();
      expect(at(bad).reasons).toContain('committee_minimum_size_unavailable');
    }
  });
});
