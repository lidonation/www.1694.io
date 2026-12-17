import type {
  BodyAggregate,
  BodyTally,
  CommitteeMember,
  GovernanceTally,
  StakeMember,
  TallyAction,
  TallyContext,
  TallyVote,
  VotingBody,
} from 'src/common/governance-tally.types';
import { drepIdAliasKey } from './drep-stake.util';

const BODY_RULES: Readonly<Record<string, readonly VotingBody[]>> = {
  no_confidence: ['drep', 'spo'],
  new_committee: ['drep', 'spo'],
  new_constitution: ['drep', 'committee'],
  hard_fork_initiation: ['drep', 'spo', 'committee'],
  parameter_change: ['drep', 'committee'],
  treasury_withdrawals: ['drep', 'committee'],
  info_action: ['drep', 'spo', 'committee'],
};
export const GOVERNANCE_ACTION_TYPES: readonly string[] = Object.freeze(
  Object.keys(BODY_RULES),
);

const ACTION_THRESHOLDS: Readonly<Record<string, readonly [string, string?]>> =
  {
    no_confidence: ['dvt_motion_no_confidence', 'pvt_motion_no_confidence'],
    new_constitution: ['dvt_update_to_constitution'],
    hard_fork_initiation: [
      'dvt_hard_fork_initiation',
      'pvt_hard_fork_initiation',
    ],
    treasury_withdrawals: ['dvt_treasury_withdrawal'],
  };
// Conway PParams.hs PPGroup assignments. Aliases cover ledger JSON and Blockfrost.
const PARAMETER_GROUPS = {
  network: [
    'maxBlockBodySize|max_block_size|2',
    'maxTxSize|max_tx_size|3',
    'maxBlockHeaderSize|max_bh_size|4',
    'maxTxExecutionUnits|max_tx_ex_units|max_tx_ex_mem|max_tx_ex_steps|20',
    'maxBlockExecutionUnits|max_block_ex_units|max_block_ex_mem|max_block_ex_steps|21',
    'maxValueSize|max_val_size|22',
    'maxCollateralInputs|max_collateral_inputs|24',
  ],
  economic: [
    'txFeePerByte|min_fee_a|0',
    'txFeeFixed|min_fee_b|1',
    'stakeAddressDeposit|key_deposit|5',
    'stakePoolDeposit|pool_deposit|6',
    'monetaryExpansion|monetary_expand_rate|rho|10',
    'treasuryCut|treasury_growth_rate|tau|11',
    'minPoolCost|min_pool_cost|16',
    'utxoCostPerByte|coins_per_utxo_size|coins_per_utxo_byte|17',
    'executionUnitPrices|execution_costs|price_mem|price_step|19',
    'minFeeRefScriptCostPerByte|min_fee_ref_script_cost_per_byte|33',
  ],
  technical: [
    'poolRetireMaxEpoch|max_epoch|7',
    'stakePoolTargetNum|optimal_pool_count|8',
    'poolPledgeInfluence|influence|9',
    'costModels|cost_models|18',
    'collateralPercentage|collateral_percent|23',
  ],
  gov: [
    'poolVotingThresholds|pool_voting_thresholds|25',
    'dRepVotingThresholds|drep_voting_thresholds|26',
    'committeeMinSize|committee_min_size|27',
    'committeeMaxTermLength|committee_max_term_length|28',
    'govActionLifetime|gov_action_lifetime|29',
    'govActionDeposit|gov_action_deposit|30',
    'dRepDeposit|drep_deposit|31',
    'dRepActivity|drep_activity|32',
  ],
} as const;
const normalize = (key: string) => key.replace(/_/g, '').toLowerCase();
const groups = new Map<string, string>();
for (const [group, rows] of Object.entries(PARAMETER_GROUPS)) {
  for (const aliases of rows)
    for (const alias of aliases.split('|')) groups.set(normalize(alias), group);
}
const SECURITY_PARAMETERS = [
  'maxBlockBodySize|max_block_size|2',
  'maxTxSize|max_tx_size|3',
  'maxBlockHeaderSize|max_bh_size|4',
  'maxValueSize|max_val_size|22',
  'maxBlockExecutionUnits|max_block_ex_units|max_block_ex_mem|max_block_ex_steps|21',
  'txFeePerByte|min_fee_a|0',
  'txFeeFixed|min_fee_b|1',
  'utxoCostPerByte|coins_per_utxo_size|coins_per_utxo_byte|17',
  'govActionDeposit|gov_action_deposit|30',
  'minFeeRefScriptCostPerByte|min_fee_ref_script_cost_per_byte|33',
];
const securityKeys = new Set(
  SECURITY_PARAMETERS.flatMap((a) => a.split('|').map(normalize)),
);
const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function parameterUpdate(description: unknown) {
  const outer = object(description);
  if (!outer) return null;
  const contents = outer.contents;
  // Ledger's tagged action encodes [previous action, parameter update, policy].
  const update =
    outer.tag === 'ParameterChange' && Array.isArray(contents)
      ? object(contents[1])
      : (object(outer.parameter_update) ?? outer);
  if (!update || Object.keys(update).length === 0) return null;
  const keys = Object.keys(update).filter(
    (key) => update[key] !== null && update[key] !== undefined,
  );
  if (keys.length === 0) return null;
  return keys.map(normalize);
}

/**
 * Whether a parameter change touches the security group, the only one pools
 * vote on. Null when the update cannot be read or names an unknown parameter.
 * Every other action type is false.
 */
export function securityRelevance(
  type: string,
  description: unknown,
): boolean | null {
  if (type !== 'parameter_change') return false;
  const update = parameterUpdate(description);
  if (update?.some((key) => securityKeys.has(key))) return true;
  if (update && update.every((key) => groups.has(key))) return false;
  return null;
}

/** Spec 25 §7.1: the bodies that may vote on each action type, per the Conway GOV rule. */
export function bodyMayVote(
  body: VotingBody,
  type: string,
  security: boolean | null,
): boolean | null {
  if (body === 'spo' && type === 'parameter_change') return security;
  return Object.hasOwn(BODY_RULES, type) && BODY_RULES[type].includes(body);
}

/** Non-negative integer facts remain exact even above Number.MAX_SAFE_INTEGER. */
export function lovelaceAmount(value: unknown): bigint | null {
  return typeof value === 'string' && /^\d+$/.test(value)
    ? BigInt(value)
    : null;
}
function fraction(value: unknown): number | null {
  if (
    typeof value !== 'number' &&
    !(typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value))
  )
    return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}
/** 0-100 with six decimals of exact integer arithmetic; a zero denominator is 0. */
export function sharePercentage(
  numerator: bigint,
  denominator: bigint,
): number {
  return denominator === 0n
    ? 0
    : Number((numerator * 100_000_000n) / denominator) / 1_000_000;
}
const keyFor = (body: VotingBody, voter: string) =>
  body === 'drep' ? drepIdAliasKey(voter) : voter;
const roleFor = (body: VotingBody) =>
  body === 'committee' ? 'constitutional_committee' : body;

function stakeRatio(
  body: 'drep' | 'spo',
  action: TallyAction,
  votes: TallyVote[],
  members: StakeMember[],
  bootstrap: boolean,
) {
  const choices = new Map(
    votes.map((v) => [keyFor(body, v.voter), v.vote.toLowerCase()]),
  );
  const seen = new Set<string>();
  let yes = 0n,
    no = 0n,
    explicitNo = 0n;
  for (const member of members) {
    const key = keyFor(body, member.voter);
    if (seen.has(key)) return null; // A duplicate distribution is not complete evidence.
    seen.add(key);
    const stake = lovelaceAmount(member.stakeLovelace);
    if (stake === null) return null;
    if (!member.active) continue;
    let choice = choices.get(key);
    if (body === 'drep' && member.voter === 'drep_always_abstain')
      choice = 'abstain';
    else if (body === 'drep' && member.voter === 'drep_always_no_confidence')
      choice = action.governance_type === 'no_confidence' ? 'yes' : 'no';
    else if (
      !choice &&
      body === 'spo' &&
      action.governance_type !== 'hard_fork_initiation'
    ) {
      if (bootstrap || member.defaultVote === 'abstain') choice = 'abstain';
      else if (member.defaultVote === 'no_confidence')
        choice = action.governance_type === 'no_confidence' ? 'yes' : 'no';
    }
    if (choice === 'yes') yes += stake;
    else if (choice !== 'abstain') {
      no += stake;
      // Only a cast ballot is explicit; automatic and default No are not.
      if (choice === 'no' && choices.get(key) === 'no') explicitNo += stake;
    }
  }
  return {
    yesPercentage: sharePercentage(yes, yes + no),
    noPercentage: sharePercentage(no, yes + no),
    explicitNoPercentage: sharePercentage(explicitNo, yes + no),
  };
}

/** The same rules as stakeRatio, over the gateway's per-choice stake totals. */
function aggregateRatio(
  body: 'drep' | 'spo',
  action: TallyAction,
  { lovelace }: BodyAggregate,
  bootstrap: boolean,
) {
  if (!lovelace) return null;
  const [yesStake, noStake, notVoted] = [
    lovelace.yes,
    lovelace.no,
    lovelace.notVoted,
  ].map(lovelaceAmount);
  if (yesStake === null || noStake === null || notVoted === null) return null;
  const motion = action.governance_type === 'no_confidence';
  let yes = yesStake;
  let no = noStake;
  if (body === 'drep') {
    const automatic = lovelaceAmount(lovelace.alwaysNoConfidence);
    if (automatic === null) return null;
    no += notVoted;
    if (motion) yes += automatic;
    else no += automatic;
  } else if (action.governance_type === 'hard_fork_initiation') no += notVoted;
  else if (!bootstrap) {
    const abstain = lovelaceAmount(lovelace.defaults?.abstain);
    const automatic = lovelaceAmount(lovelace.defaults?.noConfidence);
    if (abstain === null || automatic === null) return null;
    if (abstain + automatic > notVoted) return null;
    if (motion) yes += automatic;
    else no += automatic;
    no += notVoted - abstain - automatic;
  }
  return {
    yesPercentage: sharePercentage(yes, yes + no),
    noPercentage: sharePercentage(no, yes + no),
    explicitNoPercentage: sharePercentage(noStake, yes + no),
  };
}

function thresholdFor(
  body: VotingBody,
  action: TallyAction,
  context: TallyContext,
  update: string[] | null,
): number | null {
  if (action.governance_type === 'info_action') return null;
  if (body === 'committee') {
    const f = fraction(context.committeeThreshold);
    return f === null ? null : f * 100;
  }
  const params = context.parameters;
  if (!params) return null;
  let names: string[];
  if (action.governance_type === 'new_committee') {
    if (!context.committeeConfidence) return null;
    names = [
      `${body === 'drep' ? 'dvt' : 'pvt'}_committee_${context.committeeConfidence}`,
    ];
  } else if (action.governance_type === 'parameter_change' && body === 'spo') {
    // Pools only ever vote on security-relevant changes, under one threshold.
    names = ['pvtpp_security_group'];
  } else if (action.governance_type === 'parameter_change') {
    if (!update || update.some((key) => !groups.has(key))) return null;
    names = [
      ...new Set(update.map((key) => `dvt_p_p_${groups.get(key)}_group`)),
    ];
  } else {
    const name =
      ACTION_THRESHOLDS[action.governance_type ?? '']?.[
        body === 'drep' ? 0 : 1
      ];
    if (!name) return null;
    names = [name];
  }
  const values = names.map((name) => fraction(params[name]));
  return values.some((v) => v === null) ? null : Math.max(...values) * 100;
}

// Koios epoch_params and committee_info: Mainnet epoch 674, Preview epoch 1514.
// These values are for display only, never for ratification calculations.
const FALLBACK_THRESHOLDS = {
  dvt_motion_no_confidence: 0.67,
  dvt_committee_normal: 0.67,
  dvt_committee_no_confidence: 0.6,
  dvt_update_to_constitution: 0.75,
  dvt_hard_fork_initiation: 0.6,
  dvt_p_p_network_group: 0.67,
  dvt_p_p_economic_group: 0.67,
  dvt_p_p_technical_group: 0.67,
  dvt_p_p_gov_group: 0.75,
  dvt_treasury_withdrawal: 0.67,
  pvt_motion_no_confidence: 0.51,
  pvt_committee_normal: 0.51,
  pvt_committee_no_confidence: 0.51,
  pvt_hard_fork_initiation: 0.51,
  pvtpp_security_group: 0.51,
};

export function withDisplayThresholds(
  tally: GovernanceTally,
  action: TallyAction,
  context: TallyContext,
  network: string | undefined,
): GovernanceTally {
  // Protocol 10 activation: don't apply current defaults to bootstrap or history.
  const start =
    network === 'mainnet' ? 537 : network === 'preview' ? 743 : null;
  if (
    start === null ||
    context.epoch === null ||
    context.epoch < start ||
    tally.tallyState !== 'open' ||
    tally.bootstrapPhase === true ||
    action.governance_type === 'info_action'
  )
    return tally;

  const parameters = { ...FALLBACK_THRESHOLDS };
  for (const name of Object.keys(parameters) as (keyof typeof parameters)[]) {
    parameters[name] = fraction(context.parameters?.[name]) ?? parameters[name];
  }
  const defaults = { ...context, parameters };
  const update = parameterUpdate(action.governance_description);
  return {
    ...tally,
    tallies: tally.tallies.map((row) => {
      if (row.threshold !== null) return row;
      let fallbackThreshold: number | null;
      if (row.body === 'committee') {
        // A known vacant committee has no quorum to display.
        fallbackThreshold =
          context.committeeConfidence === null ? (2 / 3) * 100 : null;
      } else if (
        action.governance_type === 'new_committee' &&
        !defaults.committeeConfidence
      ) {
        const normal = thresholdFor(
          row.body,
          action,
          { ...defaults, committeeConfidence: 'normal' },
          update,
        );
        const noConfidence = thresholdFor(
          row.body,
          action,
          { ...defaults, committeeConfidence: 'no_confidence' },
          update,
        );
        fallbackThreshold = normal === noConfidence ? normal : null;
      } else {
        fallbackThreshold = thresholdFor(row.body, action, defaults, update);
      }
      return fallbackThreshold === null ? row : { ...row, fallbackThreshold };
    }),
  };
}

/** Votes arrive in descending chain order; aliases must never create a second member. */
function committeeChoices(
  members: CommitteeMember[],
  votes: TallyVote[],
): Map<string, string> | null {
  const owner = new Map<string, string>();
  for (const member of members) {
    for (const id of new Set([member.voter, ...(member.voterAliases ?? [])])) {
      if (owner.has(id)) return null;
      owner.set(id, member.voter);
    }
  }
  const choices = new Map<string, string>();
  for (const vote of votes) {
    const member = owner.get(vote.voter);
    if (member !== undefined && !choices.has(member))
      choices.set(member, vote.vote.toLowerCase());
  }
  return choices;
}

/** A single calculator, with unavailable evidence represented instead of guessed. */
export function calculateTally(
  action: TallyAction,
  allVotes: TallyVote[],
  context: TallyContext,
  includeCommitteeNonVoters = false,
): GovernanceTally & { committeeDidNotVote?: number | null } {
  let committeeDidNotVote: number | null = null;
  const type = action.governance_type ?? '';
  const update =
    type === 'parameter_change'
      ? parameterUpdate(action.governance_description)
      : null;
  const securityRelevant = securityRelevance(
    type,
    action.governance_description,
  );
  const major =
    context.parameters?.protocol_major_ver ??
    context.parameters?.protocol_major;
  const bootstrapPhase =
    typeof major === 'number' && Number.isInteger(major) && major >= 9
      ? major === 9
      : null;
  let votingBodies = Object.hasOwn(BODY_RULES, type)
    ? [...BODY_RULES[type]]
    : [];
  // Ratify.hs applies pvtPPSecurityGroup in bootstrap too; only DRep votes are
  // suspended. The GOV rule rejects pool votes on non-security changes, so a
  // recorded pool vote proves eligibility when the update itself is unreadable.
  const aggregate = context.aggregate;
  const poolsVoted = aggregate
    ? aggregate.spo.votes.yes +
        aggregate.spo.votes.no +
        aggregate.spo.votes.abstain >
      0
    : allVotes.some((v) => v.voter_role.toLowerCase() === 'spo');
  if (
    type === 'parameter_change' &&
    (securityRelevant === true || (securityRelevant === null && poolsVoted))
  )
    votingBodies = ['drep', 'spo', 'committee'];
  const tallies = votingBodies.map((body): BodyTally => {
    const votes = allVotes.filter(
      (v) =>
        v.voter_role.toLowerCase() === roleFor(body) &&
        ['yes', 'no', 'abstain'].includes(v.vote.toLowerCase()),
    );
    const totals: BodyAggregate | undefined =
      aggregate &&
      (body === 'committee'
        ? { votes: aggregate.committee, lovelace: null }
        : aggregate[body]);
    const count = (choice: 'yes' | 'no' | 'abstain') =>
      totals
        ? totals.votes[choice]
        : votes.filter((v) => v.vote.toLowerCase() === choice).length;
    const stake = (choice: 'yes' | 'no' | 'abstain'): string | null => {
      if (body === 'committee') return null;
      if (totals) return totals.lovelace?.[choice] ?? null;
      let total = 0n;
      for (const v of votes.filter((v) => v.vote.toLowerCase() === choice)) {
        const n =
          lovelaceAmount(v.voting_power_lovelace) ??
          lovelaceAmount(v.epoch_stake_lovelace);
        if (n === null) return null;
        total += n;
      }
      return String(total);
    };
    const availability: string[] = [];
    let threshold = thresholdFor(body, action, context, update);
    let ratio: {
      yesPercentage: number;
      noPercentage: number;
      explicitNoPercentage: number;
    } | null = null;
    let membersSeated: number | null = null;
    let seatedYes: number | null = null;
    let seatedNo: number | null = null;
    let seatedAbstain: number | null = null;
    let seatedNotVoted: number | null = null;
    if (context.epoch === null)
      availability.push('evaluation_epoch_unavailable');
    if (body === 'drep' && bootstrapPhase !== false) {
      availability.push(
        bootstrapPhase
          ? 'bootstrap_not_counted'
          : 'protocol_version_unavailable',
      );
      threshold = null;
    } else if (body === 'committee') {
      if (context.committeeMembers && context.epoch !== null) {
        const eligible = context.committeeMembers.filter((m) => m.eligible);
        const choices = committeeChoices(context.committeeMembers, votes);
        if (choices) {
          membersSeated = eligible.length;
          seatedYes = eligible.filter(
            (m) => choices.get(m.voter) === 'yes',
          ).length;
          seatedAbstain = eligible.filter(
            (m) => choices.get(m.voter) === 'abstain',
          ).length;
          seatedNo = membersSeated - seatedYes - seatedAbstain;
          seatedNotVoted = eligible.filter((m) => !choices.has(m.voter)).length;
          if (includeCommitteeNonVoters) committeeDidNotVote = seatedNotVoted;
          const denominator = seatedYes + seatedNo;
          ratio = {
            yesPercentage: sharePercentage(
              BigInt(seatedYes),
              BigInt(denominator),
            ),
            noPercentage: sharePercentage(
              BigInt(seatedNo),
              BigInt(denominator),
            ),
            explicitNoPercentage: sharePercentage(
              BigInt(seatedNo - seatedNotVoted),
              BigInt(denominator),
            ),
          };
        }
      }
      if (membersSeated === null)
        availability.push('committee_membership_unavailable');
    } else if (bootstrapPhase !== null && context.epoch !== null) {
      const distribution =
        body === 'drep' ? context.drepDistribution : context.poolDistribution;
      if (totals) ratio = aggregateRatio(body, action, totals, bootstrapPhase);
      else if (distribution)
        ratio = stakeRatio(body, action, votes, distribution, bootstrapPhase);
      if (!ratio) availability.push('complete_stake_distribution_unavailable');
    } else availability.push('protocol_version_unavailable');
    if (
      type === 'parameter_change' &&
      (!update || update.some((key) => !groups.has(key)))
    )
      availability.push('parameter_update_unavailable');
    if (
      type !== 'info_action' &&
      threshold === null &&
      !availability.includes('bootstrap_not_counted')
    )
      availability.push('threshold_unavailable');
    return {
      body,
      yes: count('yes'),
      no: count('no'),
      abstain: count('abstain'),
      yesStakeLovelace: stake('yes'),
      noStakeLovelace: stake('no'),
      abstainStakeLovelace: stake('abstain'),
      yesPercentage: ratio?.yesPercentage ?? null,
      noPercentage: ratio?.noPercentage ?? null,
      explicitNoPercentage: ratio?.explicitNoPercentage ?? null,
      threshold,
      membersSeated,
      seatedYes,
      seatedNo,
      seatedAbstain,
      seatedNotVoted,
      availability,
    };
  });
  const final = [
    action.ratified_epoch,
    action.enacted_epoch,
    action.dropped_epoch,
    action.expired_epoch,
  ].some((e) => e !== null && e !== undefined);
  let tallyState: GovernanceTally['tallyState'] = 'unknown';
  if (final) tallyState = 'final';
  else if (
    context.epoch !== null &&
    typeof action.expiration_epoch === 'number' &&
    action.expiration_epoch >= context.epoch
  )
    tallyState = 'open';
  return {
    votingBodies,
    securityRelevant,
    bootstrapPhase,
    tallyState,
    evaluationEpoch: context.epoch,
    tallies,
    ...(includeCommitteeNonVoters ? { committeeDidNotVote } : {}),
  };
}
