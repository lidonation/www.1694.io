import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bodyMayVote,
  calculateTally,
  securityRelevance,
} from './governance-tally';
import type {
  TallyAction,
  TallyContext,
  TallyVote,
} from 'src/common/governance-tally.types';

const context: TallyContext = {
  epoch: 30,
  parameters: {
    protocol_major_ver: 10,
    dvt_motion_no_confidence: 0.67,
    pvt_motion_no_confidence: 0.51,
    dvt_committee_normal: 0.67,
    dvt_committee_no_confidence: 0.6,
    pvt_committee_normal: 0.51,
    pvt_committee_no_confidence: 0.5,
    dvt_update_to_constitution: 0.75,
    dvt_hard_fork_initiation: 0.6,
    pvt_hard_fork_initiation: 0.51,
    dvt_p_p_network_group: 0.67,
    dvt_p_p_economic_group: 0.68,
    dvt_p_p_technical_group: 0.69,
    dvt_p_p_gov_group: 0.75,
    dvt_treasury_withdrawal: 0.67,
    pvtpp_security_group: 0.51,
  },
  committeeConfidence: 'normal',
  committeeThreshold: 2 / 3,
  drepDistribution: null,
  poolDistribution: null,
  committeeMembers: null,
};
const action = (type = 'info_action', description?: unknown): TallyAction => ({
  id: 'a',
  expiration_epoch: 40,
  governance_type: type,
  governance_description: description,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
});
const vote = (
  voter: string,
  role: string,
  choice: string,
  power: string | null = '100',
): TallyVote => ({
  voter,
  voter_role: role,
  vote: choice,
  voting_power_lovelace: power,
  vote_epoch: 20,
});
const body = (type: string, which = 'drep', desc?: unknown, ctx = context) =>
  calculateTally(action(type, desc), [], ctx).tallies.find(
    (t) => t.body === which,
  );
describe('shared governance tally contract', () => {
  it.each([
    ['no_confidence', undefined, ['drep', 'spo']],
    ['new_committee', undefined, ['drep', 'spo']],
    ['new_constitution', undefined, ['drep', 'committee']],
    ['hard_fork_initiation', undefined, ['drep', 'spo', 'committee']],
    ['parameter_change', { costModels: {} }, ['drep', 'committee']],
    [
      'parameter_change',
      { tag: 'ParameterChange', contents: [null, { maxTxSize: 0 }, null] },
      ['drep', 'spo', 'committee'],
    ],
    ['treasury_withdrawals', undefined, ['drep', 'committee']],
    ['info_action', undefined, ['drep', 'spo', 'committee']],
  ])('lists only applicable bodies for %s', (type, desc, bodies) => {
    const result = calculateTally(
      action(type, desc),
      [vote('p', 'spo', 'yes')],
      context,
    );
    expect(result.votingBodies).toEqual(bodies);
    expect(result.tallies.map((t) => t.body)).toEqual(bodies);
  });
  it.each([
    ['max_block_size'],
    ['max_tx_size'],
    ['max_bh_size'],
    ['max_val_size'],
    ['max_block_ex_mem'],
    ['max_block_ex_steps'],
    ['min_fee_a'],
    ['min_fee_b'],
    ['coins_per_utxo_size'],
    ['gov_action_deposit'],
    ['min_fee_ref_script_cost_per_byte'],
  ])(
    'recognizes security parameter %s, including zero-valued updates',
    (key) => {
      expect(
        calculateTally(action('parameter_change', { [key]: 0 }), [], context)
          .securityRelevant,
      ).toBe(true);
    },
  );
  it('does not scan prose, arbitrary nested values or titles for security parameters', () => {
    expect(
      calculateTally(
        action('parameter_change', {
          costModels: { maxTxSize: 1 },
          title: 'maxTxSize',
        }),
        [],
        context,
      ).securityRelevant,
    ).toBeNull();
    expect(
      calculateTally(
        action('parameter_change', { costModels: { maxTxSize: 1 } }),
        [],
        context,
      ).securityRelevant,
    ).toBe(false);
  });
  it.each([
    ['no_confidence', 'drep', 0.67],
    ['no_confidence', 'spo', 0.51],
    ['new_committee', 'drep', 0.67],
    ['new_committee', 'spo', 0.51],
    ['new_constitution', 'drep', 0.75],
    ['hard_fork_initiation', 'drep', 0.6],
    ['hard_fork_initiation', 'spo', 0.51],
    ['treasury_withdrawals', 'drep', 0.67],
  ])('selects the %s %s threshold', (type, which, threshold) => {
    expect(body(type, which)?.threshold).toBeCloseTo(threshold * 100);
  });
  it('uses the highest touched parameter group, never the lowest of all groups', () => {
    expect(
      body('parameter_change', 'drep', { maxTxSize: 1, govActionDeposit: 1 })
        ?.threshold,
    ).toBe(75);
    expect(
      body('parameter_change', 'drep', { cost_models: {} })?.threshold,
    ).toBe(69);
    expect(body('parameter_change', 'spo', { min_fee_a: 0 })?.threshold).toBe(
      51,
    );
    expect(
      body('parameter_change', 'drep', { maxTxSize: 1, unknown_parameter: 1 })
        ?.threshold,
    ).toBeNull();
  });
  it('keeps a known security voter even when an additional parameter group is unknown', () => {
    const result = calculateTally(
      action('parameter_change', { maxTxSize: 1, unknown: 2 }),
      [],
      context,
    );
    expect(result.securityRelevant).toBe(true);
    expect(result.votingBodies).toContain('spo');
    expect(result.tallies[0].threshold).toBeNull();
    expect(result.tallies.find((t) => t.body === 'spo')?.threshold).toBe(51);
  });
  it('an unreadable update keeps recorded pool votes, since the ledger only accepts them on security changes', () => {
    const unknown = action('parameter_change', null);
    expect(calculateTally(unknown, [], context).votingBodies).toEqual([
      'drep',
      'committee',
    ]);
    const result = calculateTally(
      unknown,
      [vote('p', 'spo', 'yes'), vote('d', 'drep', 'no')],
      context,
    );
    expect(result.securityRelevant).toBeNull();
    expect(result.votingBodies).toEqual(['drep', 'spo', 'committee']);
    expect(result.tallies.find((t) => t.body === 'spo')).toMatchObject({
      yes: 1,
      threshold: 51,
    });
    expect(
      calculateTally(
        action('parameter_change', { cost_models: {} }),
        [vote('p', 'spo', 'yes')],
        context,
      ).votingBodies,
    ).not.toContain('spo');
  });
  it('unknown object-property action names are not table entries', () => {
    for (const type of ['__proto__', 'constructor', 'toString'])
      expect(calculateTally(action(type), [], context).votingBodies).toEqual(
        [],
      );
  });
  it('uses the no-confidence committee-update thresholds and never guesses missing state', () => {
    const ctx = { ...context, committeeConfidence: 'no_confidence' as const };
    expect(body('new_committee', 'drep', undefined, ctx)?.threshold).toBe(60);
    expect(body('new_committee', 'spo', undefined, ctx)?.threshold).toBe(50);
    expect(
      body('new_committee', 'drep', undefined, {
        ...context,
        committeeConfidence: null,
      })?.threshold,
    ).toBeNull();
  });
  it('info actions have no threshold; missing, malformed and out-of-range parameters are null, zero is real', () => {
    expect(
      calculateTally(action(), [], context).tallies.every(
        (t) => t.threshold === null,
      ),
    ).toBe(true);
    for (const value of [undefined, null, '', false, [], {}, NaN, -0.1, 1.1]) {
      expect(
        body('no_confidence', 'drep', undefined, {
          ...context,
          parameters: {
            protocol_major_ver: 10,
            dvt_motion_no_confidence: value,
          },
        })?.threshold,
      ).toBeNull();
    }
    expect(
      body('no_confidence', 'drep', undefined, {
        ...context,
        parameters: { protocol_major_ver: 10, dvt_motion_no_confidence: 0 },
      })?.threshold,
    ).toBe(0);
  });
  it('bootstrap follows the evaluation protocol version, not wall-clock or proposed version', () => {
    const result = calculateTally(
      action('parameter_change', { maxTxSize: 1 }),
      [vote('d', 'drep', 'yes')],
      {
        ...context,
        parameters: { protocol_major_ver: 9, pvtpp_security_group: 0.51 },
      },
    );
    expect(result.bootstrapPhase).toBe(true);
    expect(result.tallies[0].availability).toContain('bootstrap_not_counted');
    // Ratify.hs gates only DRep thresholds on bootstrap; pools still vote on security groups.
    expect(result.votingBodies).toEqual(['drep', 'spo', 'committee']);
    expect(result.tallies.find((t) => t.body === 'spo')?.threshold).toBe(51);
    expect(result.tallies[0]).toMatchObject({
      yesPercentage: null,
      noPercentage: null,
      threshold: null,
    });
    expect(
      calculateTally(action(), [], { ...context, parameters: null })
        .bootstrapPhase,
    ).toBeNull();
  });
  it.each([
    'ratified_epoch',
    'enacted_epoch',
    'dropped_epoch',
    'expired_epoch',
  ] as const)('a recorded %s makes the tally final', (key) => {
    expect(
      calculateTally({ ...action(), [key]: 20 }, [], context).tallyState,
    ).toBe('final');
    expect(calculateTally(action(), [], context).tallyState).toBe('open');
  });
  it('does not label a stale or unbounded lifecycle record as voting open', () => {
    expect(
      calculateTally({ ...action(), expiration_epoch: 29 }, [], context)
        .tallyState,
    ).toBe('unknown');
    expect(
      calculateTally({ ...action(), expiration_epoch: null }, [], context)
        .tallyState,
    ).toBe('unknown');
    expect(
      calculateTally(action(), [], { ...context, epoch: null }).tallyState,
    ).toBe('unknown');
  });
  it('sums immutable vote stake as integer strings and uses only exact vote-epoch fallback', () => {
    const result = calculateTally(
      action(),
      [
        vote('d', 'drep', 'yes', '90071992547409930000'),
        { ...vote('e', 'drep', 'yes', null), epoch_stake_lovelace: '7' },
        vote('f', 'drep', 'no', null),
      ],
      context,
    );
    expect(result.tallies[0]).toMatchObject({
      yes: 2,
      no: 1,
      yesStakeLovelace: '90071992547409930007',
      noStakeLovelace: null,
      yesPercentage: null,
    });
  });
  it('DRep ledger ratios exclude inactive and abstaining stake, include nonvoters and automatic no-confidence', () => {
    const ctx = {
      ...context,
      drepDistribution: [
        { voter: 'd', stakeLovelace: '60', active: true },
        { voter: 'a', stakeLovelace: '100', active: true },
        { voter: 'inactive', stakeLovelace: '9999', active: false },
        { voter: 'nonvoter', stakeLovelace: '20', active: true },
        {
          voter: 'drep_always_no_confidence',
          stakeLovelace: '20',
          active: true,
        },
        { voter: 'drep_always_abstain', stakeLovelace: '9999', active: true },
      ],
    };
    const votes = [
      vote('d', 'drep', 'yes', '1'),
      vote('a', 'drep', 'abstain'),
      vote('inactive', 'drep', 'yes'),
    ];
    expect(
      calculateTally(action('no_confidence'), votes, ctx).tallies[0],
    ).toMatchObject({ yesPercentage: 80, noPercentage: 20 });
    expect(
      calculateTally(action('treasury_withdrawals'), votes, ctx).tallies[0],
    ).toMatchObject({ yesPercentage: 60, noPercentage: 40 });
    expect(
      calculateTally(action('no_confidence'), votes, { ...ctx, epoch: 29 })
        .tallies[0].yesPercentage,
    ).toBe(80);
  });
  it('explicit No is only the stake of cast No ballots, never nonvoters or automatic no-confidence', () => {
    const ctx = {
      ...context,
      drepDistribution: [
        { voter: 'y', stakeLovelace: '50', active: true },
        { voter: 'n', stakeLovelace: '10', active: true },
        { voter: 'inactive', stakeLovelace: '9999', active: false },
        { voter: 'nonvoter', stakeLovelace: '20', active: true },
        {
          voter: 'drep_always_no_confidence',
          stakeLovelace: '20',
          active: true,
        },
      ],
    };
    const votes = [
      vote('y', 'drep', 'yes'),
      vote('n', 'drep', 'no'),
      vote('inactive', 'drep', 'no'),
    ];
    expect(
      calculateTally(action('treasury_withdrawals'), votes, ctx).tallies[0],
    ).toMatchObject({
      yesPercentage: 50,
      noPercentage: 50,
      explicitNoPercentage: 10,
    });
    expect(
      calculateTally(action('no_confidence'), votes, ctx).tallies[0],
    ).toMatchObject({
      yesPercentage: 70,
      noPercentage: 30,
      explicitNoPercentage: 10,
    });
    expect(
      calculateTally(action('treasury_withdrawals'), votes, context).tallies[0]
        .explicitNoPercentage,
    ).toBeNull();
  });
  it('pool defaults differ for hard forks and bootstrap, and ineligible pool votes do not add rows', () => {
    const ctx = {
      ...context,
      poolDistribution: [
        { voter: 'p', stakeLovelace: '60', active: true },
        {
          voter: 'q',
          stakeLovelace: '40',
          active: true,
          defaultVote: 'abstain' as const,
        },
      ],
    };
    const votes = [vote('p', 'spo', 'yes')];
    expect(
      calculateTally(action('no_confidence'), votes, ctx).tallies.find(
        (t) => t.body === 'spo',
      ),
    ).toMatchObject({ yesPercentage: 100, noPercentage: 0 });
    expect(
      calculateTally(action('hard_fork_initiation'), votes, ctx).tallies.find(
        (t) => t.body === 'spo',
      ),
    ).toMatchObject({ yesPercentage: 60, noPercentage: 40 });
    expect(
      calculateTally(action('treasury_withdrawals'), votes, ctx).votingBodies,
    ).not.toContain('spo');
  });
  it('committee returns actual counts and uses seated eligible members, not voters as membership', () => {
    const ctx = {
      ...context,
      committeeMembers: [
        { voter: 'c', eligible: true },
        { voter: 'd', eligible: true },
        { voter: 'a', eligible: true },
        { voter: 'r', eligible: false },
      ],
    };
    const votes = [
      vote('c', 'constitutional_committee', 'yes', null),
      vote('a', 'constitutional_committee', 'abstain', null),
      vote('r', 'constitutional_committee', 'yes', null),
    ];
    expect(
      calculateTally(action('new_constitution'), votes, ctx).tallies[1],
    ).toMatchObject({
      yes: 2,
      abstain: 1,
      membersSeated: 3,
      seatedYes: 1,
      seatedNo: 1,
      seatedAbstain: 1,
      yesPercentage: 50,
      noPercentage: 50,
    });
    expect(
      calculateTally(action('new_constitution'), votes, ctx).tallies[1]
        .threshold,
    ).toBeCloseTo((100 * 2) / 3);
    expect(
      calculateTally(action('new_constitution'), votes, context).tallies[1],
    ).toMatchObject({ yes: 2, membersSeated: null, yesPercentage: null });
  });
  it.each([
    {
      name: 'nobody voted',
      choices: ['missing', 'missing'],
      counts: [0, 2, 0],
    },
    {
      name: 'everybody abstained',
      choices: ['abstain', 'abstain'],
      counts: [0, 0, 2],
    },
    { name: 'full Yes', choices: ['yes', 'yes'], counts: [2, 0, 0] },
    {
      name: 'explicit No and non-voter',
      choices: ['no', 'missing'],
      counts: [0, 2, 0],
    },
    {
      name: 'mixed votes',
      choices: ['yes', 'no', 'abstain', 'missing'],
      counts: [1, 2, 1],
    },
    { name: 'empty committee', choices: [], counts: [0, 0, 0] },
  ])(
    'seated counts partition membership and match ratios: $name',
    ({ choices, counts }) => {
      const tally = calculateTally(
        action('new_constitution'),
        choices.flatMap((choice, i) =>
          choice === 'missing'
            ? []
            : [vote(String(i), 'constitutional_committee', choice)],
        ),
        {
          ...context,
          committeeMembers: choices.map((_, i) => ({
            voter: String(i),
            eligible: true,
          })),
        },
      ).tallies[1];
      const [yes, no, abstain] = counts;
      const missing = choices.filter((choice) => choice === 'missing').length;
      expect(tally).toMatchObject({
        membersSeated: yes + no + abstain,
        seatedYes: yes,
        seatedNo: no,
        seatedAbstain: abstain,
        seatedNotVoted: missing,
      });
      expect(tally.explicitNoPercentage).toBeCloseTo(
        yes + no === 0 ? 0 : (100 * (no - missing)) / (yes + no),
        5,
      );
      // The public percentage helper truncates to six decimal places.
      expect(tally.yesPercentage).toBeCloseTo(
        yes + no === 0 ? 0 : (100 * yes) / (yes + no),
        5,
      );
      expect(tally.noPercentage).toBeCloseTo(
        yes + no === 0 ? 0 : (100 * no) / (yes + no),
        5,
      );
      expect(tally.availability).not.toContain(
        'committee_membership_unavailable',
      );
    },
  );
  it.each([
    { ...context },
    {
      ...context,
      committeeMembers: [
        { voter: 'c', eligible: true },
        { voter: 'c', eligible: true },
      ],
    },
    {
      ...context,
      epoch: null,
      committeeMembers: [{ voter: 'c', eligible: true }],
    },
  ])('unavailable membership never becomes zero seated counts (%#)', (ctx) => {
    const tally = calculateTally(action('new_constitution'), [], ctx)
      .tallies[1];
    expect(tally).toMatchObject({
      membersSeated: null,
      seatedYes: null,
      seatedNo: null,
      seatedAbstain: null,
      yesPercentage: null,
      noPercentage: null,
    });
    expect(tally.availability).toContain('committee_membership_unavailable');
  });
  it('stake bodies never carry seated counts even with committee evidence', () => {
    const tally = calculateTally(action('hard_fork_initiation'), [], {
      ...context,
      committeeMembers: [{ voter: 'c', eligible: true }],
    });
    for (const row of tally.tallies.filter((t) => t.body !== 'committee'))
      expect(row).toMatchObject({
        membersSeated: null,
        seatedYes: null,
        seatedNo: null,
        seatedAbstain: null,
      });
  });
  it('frontend and backend share the identical public tally contract', () => {
    const backend = readFileSync(
      resolve(__dirname, '../common/governance-tally.types.ts'),
      'utf8',
    )
      .split('export interface TallyAction')[0]
      .trim();
    const frontend = readFileSync(
      resolve(__dirname, '../../../frontend/types/governance-tally.ts'),
      'utf8',
    ).trim();
    expect(frontend).toBe(backend);
  });
  it('missing or malformed distributions never become fabricated zeroes or partial percentages', () => {
    for (const distribution of [
      null,
      [{ voter: 'd', stakeLovelace: 'bad', active: true }],
    ]) {
      expect(
        calculateTally(action(), [], {
          ...context,
          drepDistribution: distribution,
        }).tallies[0].yesPercentage,
      ).toBeNull();
    }
    expect(
      calculateTally(action(), [], { ...context, drepDistribution: [] })
        .tallies[0].yesPercentage,
    ).toBe(0);
    expect(calculateTally(action('unknown'), [], context).votingBodies).toEqual(
      [],
    );
  });
});

describe('who may vote on each action type (spec 25 §7.1)', () => {
  it.each([
    ['no_confidence', true, false],
    ['new_committee', true, false],
    ['new_constitution', false, true],
    ['hard_fork_initiation', true, true],
    ['treasury_withdrawals', false, true],
    ['info_action', true, true],
  ])('%s: pool %s, committee %s', (type, spo, committee) => {
    expect(bodyMayVote('spo', type, securityRelevance(type, null))).toBe(spo);
    expect(bodyMayVote('committee', type, securityRelevance(type, null))).toBe(
      committee,
    );
    expect(bodyMayVote('drep', type, false)).toBe(true);
  });

  it('lets a pool vote on a parameter change only when it touches the security group', () => {
    const change = (update: Record<string, unknown>) =>
      securityRelevance('parameter_change', {
        tag: 'ParameterChange',
        contents: [null, update, null],
      });
    expect(
      bodyMayVote('spo', 'parameter_change', change({ maxTxSize: 16384 })),
    ).toBe(true);
    expect(
      bodyMayVote('spo', 'parameter_change', change({ committeeMinSize: 7 })),
    ).toBe(false);
    expect(
      bodyMayVote('spo', 'parameter_change', change({ notAParameter: 1 })),
    ).toBeNull();
    expect(
      bodyMayVote(
        'spo',
        'parameter_change',
        securityRelevance('parameter_change', null),
      ),
    ).toBeNull();
    expect(bodyMayVote('committee', 'parameter_change', null)).toBe(true);
  });

  it('refuses an unknown action type to every body', () => {
    expect(bodyMayVote('spo', 'unknown', false)).toBe(false);
    expect(bodyMayVote('committee', 'unknown', false)).toBe(false);
  });
});
