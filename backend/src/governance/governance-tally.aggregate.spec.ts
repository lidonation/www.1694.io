import { describe, expect, it } from 'vitest';
import { calculateTally } from './governance-tally';
import type {
  BodyLovelace,
  TallyAction,
  TallyAggregate,
  TallyContext,
} from 'src/common/governance-tally.types';

const action = (type: string): TallyAction => ({
  id: 'a',
  governance_type: type,
  expiration_epoch: 40,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
});
const drepLovelace: BodyLovelace = {
  yes: '600',
  no: '100',
  abstain: '50',
  notVoted: '200',
  alwaysNoConfidence: '100',
};
const aggregate = (
  spo: Partial<BodyLovelace> | null = {},
  drep: BodyLovelace | null = drepLovelace,
): TallyAggregate => ({
  drep: { votes: { yes: 3, no: 1, abstain: 1 }, lovelace: drep },
  spo: {
    votes: { yes: 2, no: 1, abstain: 0 },
    lovelace:
      spo === null
        ? null
        : {
            yes: '500',
            no: '100',
            abstain: '0',
            notVoted: '400',
            defaults: { abstain: '100', noConfidence: '100' },
            ...spo,
          },
  },
  committee: { yes: 4, no: 0, abstain: 1 },
});
const context = (
  agg: TallyAggregate,
  major = 10,
  overrides: Partial<TallyContext> = {},
): TallyContext => ({
  epoch: 30,
  parameters: {
    protocol_major_ver: major,
    dvt_motion_no_confidence: 0.67,
    pvt_motion_no_confidence: 0.51,
    pvt_hard_fork_initiation: 0.51,
    dvt_hard_fork_initiation: 0.6,
  },
  committeeConfidence: null,
  committeeThreshold: null,
  drepDistribution: null,
  poolDistribution: null,
  committeeMembers: null,
  aggregate: agg,
  ...overrides,
});
const body = (type: string, which: string, ctx: TallyContext) =>
  calculateTally(action(type), [], ctx).tallies.find((t) => t.body === which);

describe('tally from the gateway aggregate', () => {
  it('takes counts and stake from the aggregate, never from vote rows', () => {
    const drep = body('info_action', 'drep', context(aggregate()));
    expect(drep).toMatchObject({
      yes: 3,
      no: 1,
      abstain: 1,
      yesStakeLovelace: '600',
      noStakeLovelace: '100',
      abstainStakeLovelace: '50',
    });
    expect(
      body('info_action', 'committee', context(aggregate())),
    ).toMatchObject({ yes: 4, no: 0, abstain: 1, yesStakeLovelace: null });
  });

  it('counts silent DRep stake as no and always-no-confidence by action type', () => {
    expect(body('info_action', 'drep', context(aggregate()))).toMatchObject({
      yesPercentage: 60,
      noPercentage: 40,
    });
    expect(body('no_confidence', 'drep', context(aggregate()))).toMatchObject({
      yesPercentage: 70,
      noPercentage: 30,
    });
  });

  it('splits silent pool stake by default vote after bootstrap', () => {
    expect(body('info_action', 'spo', context(aggregate()))).toMatchObject({
      yesStakeLovelace: '500',
      yesPercentage: 55.555555,
    });
    expect(body('no_confidence', 'spo', context(aggregate()))).toMatchObject({
      yesPercentage: 66.666666,
    });
  });

  it('explicit No is the cast No stake over the same denominator, never silent or automatic stake', () => {
    expect(body('info_action', 'drep', context(aggregate()))).toMatchObject({
      noPercentage: 40,
      explicitNoPercentage: 10,
    });
    expect(body('no_confidence', 'drep', context(aggregate()))).toMatchObject({
      noPercentage: 30,
      explicitNoPercentage: 10,
    });
    expect(body('info_action', 'spo', context(aggregate()))).toMatchObject({
      noPercentage: 44.444444,
      explicitNoPercentage: 11.111111,
    });
    expect(body('info_action', 'spo', context(aggregate(null)))).toMatchObject({
      explicitNoPercentage: null,
    });
  });

  it('counts every silent pool as no on a hard fork and as abstaining in bootstrap', () => {
    expect(
      body('hard_fork_initiation', 'spo', context(aggregate())),
    ).toMatchObject({ yesPercentage: 50, noPercentage: 50 });
    expect(body('info_action', 'spo', context(aggregate(), 9))).toMatchObject({
      yesPercentage: 83.333333,
    });
  });

  it('leaves the ratio unavailable, never zero, when stake or defaults were not read', () => {
    const unread = body(
      'info_action',
      'spo',
      context(aggregate({ defaults: null })),
    );
    expect(unread).toMatchObject({ yes: 2, yesPercentage: null });
    expect(unread?.availability).toContain(
      'complete_stake_distribution_unavailable',
    );
    const noSnapshot = body(
      'info_action',
      'drep',
      context(aggregate({}, null)),
    );
    expect(noSnapshot).toMatchObject({
      yes: 3,
      yesStakeLovelace: null,
      yesPercentage: null,
    });
  });

  it('adds pools to a parameter change the pools voted on', () => {
    const tally = calculateTally(
      { ...action('parameter_change'), governance_description: null },
      [],
      context(aggregate()),
    );
    expect(tally.votingBodies).toEqual(['drep', 'spo', 'committee']);
  });
});
