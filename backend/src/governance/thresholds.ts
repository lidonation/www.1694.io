/**
 * The one place governance thresholds are resolved. Every tally runs through
 * here: `thresholdFor` gives the exact ledger threshold from the evaluation
 * epoch's protocol parameters and committee state (used for pass/fail), and
 * `withDisplayThresholds` fills `fallbackThreshold` from hardcoded values
 * whenever the exact inputs are unavailable, so a threshold can always be
 * drawn and written next to an on-chain result.
 */
import type {
  GovernanceTally,
  TallyAction,
  TallyContext,
  VotingBody,
} from 'src/common/governance-tally.types';
import { bech32 } from 'bech32';
import { isMainnetNetChangeLimitAction } from 'src/governance-actions/net-change-limit-actions';
import {
  ACTION_THRESHOLDS,
  fraction,
  groups,
  parameterUpdate,
} from './governance-tally';

export function thresholdFor(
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

/**
 * Conway genesis values (mainnet and preview). No enacted parameter change has
 * moved them: Koios epoch_params at mainnet epoch 674 and preview epoch 1514
 * still return exactly these. Display only, never for pass/fail.
 */
export const FALLBACK_THRESHOLDS = Object.freeze({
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
});
/** Conway genesis committee quorum, 2/3, unchanged by every UpdateCommittee since. */
export const FALLBACK_COMMITTEE_THRESHOLD = 2 / 3;

/** `txhash#ix` for either that form or a CIP-129 `gov_action1…` id. */
function actionRef(id: string): string | null {
  if (/^[0-9a-f]{64}#\d+$/.test(id)) return id;
  try {
    const decoded = bech32.decode(id, 128);
    if (decoded.prefix !== 'gov_action') return null;
    const bytes = Buffer.from(bech32.fromWords(decoded.words));
    if (bytes.length < 33) return null;
    let index = 0;
    for (const b of bytes.subarray(32)) index = index * 256 + b;
    return `${bytes.subarray(0, 32).toString('hex')}#${index}`;
  } catch {
    return null;
  }
}

type InfoBasis = 'net_change_limit' | 'budget' | 'proposal';
interface InfoRule {
  basis: InfoBasis;
  /** DRep Yes share of active voting stake, 0-100. */
  drep: number;
  /** CC Yes share of seated members, 0-100, when the action asks for one. */
  committee?: number;
}
const NCL: InfoRule = { basis: 'net_change_limit', drep: 50 };
const BUDGET: InfoRule = { basis: 'budget', drep: 50 };

/**
 * Mainnet Info Actions with a pass rule: the Constitution's (TREASURY-01a for
 * a Net Change Limit, Article IV for a budget, both DRep > 50% of active
 * voting stake) or the stricter rule the action itself states in its anchor
 * (Intersect and other proposers). Each line was read from the action's
 * on-chain metadata on 2026-12-20. Display only: the ledger never ratifies an
 * Info Action.
 */
const MAINNET_INFO_RULES: ReadonlyArray<[string, InfoRule]> = [
  // "considered ratified with a threshold of greater than 67%"
  [
    'gov_action10ueqgzwenxr39le68n0se9peu92r7gm2846xwehh3u0ahc0qd0uqqyljxu5',
    { basis: 'net_change_limit', drep: 67 },
  ],
  [
    'gov_action1nd3t833j7v5sz65k3tp9yyvztw60sjcjgcgjr37682s3m7frwrusqmd2k80',
    NCL,
  ],
  [
    'gov_action10k0unljvaej0kd89w7pn0zkgdx59c7xkl0x5q78dzvdtd73u0kmqq5xl5y5',
    NCL,
  ],
  [
    'gov_action1vdlrcftd48qn2zz8egepr6xyfcmxpfz8r69k769gc5mhg662adesq9yy8pl',
    NCL,
  ],
  // "greater than 50% ... and the Constitutional Committee deems it Constitutional"
  [
    'gov_action169kllwhfmp488je5x5rwvufd08p8sztdcf0ghf5sp6ey2gnjdwaqql47xry',
    { ...NCL, committee: (2 / 3) * 100 },
  ],
  [
    'gov_action1m3xx08yv788vfxqh6nfvrjtvmqpwezsy0ggaczctkyjmttc2wmxsq4jsr7q',
    NCL,
  ],
  [
    'gov_action1wwjwkg2g0qwr0mehey9r8gwn6qz3r28wl6wdl2s75kfmpy8j87tqqtft9tp',
    NCL,
  ],
  [
    'gov_action15atytcy8ru7mkcs8m7r8mx7k5x36t0h6grtgmak6v5wmf4nq07lsqhakceq',
    NCL,
  ],
  [
    'gov_action1udcsf62atz6elc3fl0a3gvtdzh62z7ztfkt0387aawg3lq02kyvsq694cc5',
    NCL,
  ],
  // Intersect 2025 budget: "DRep >= 50% +1 lovelace and a CC vote of at least 5 of 7 members"
  [
    'gov_action1u9x73kwufaxa70lfy59g4ynwyrcsaxdcd0gxzzmh67s9fxq4j8hqqk2phgh',
    { ...BUDGET, committee: (5 / 7) * 100 },
  ],
  // Intersect Budget Process Framework: "a minimum of 51% by stake support from DReps"
  [
    'gov_action1a95na44kgedjk3k64ajpfp4p9d9jj3sgzc6tt9nmnkvgj7c9nraqq7g4d2u',
    { basis: 'proposal', drep: 51 },
  ],
  [
    'gov_action1h4ygjv0hjfj3lmafcm76rpdzcm8vsvj9k5wejn3npyxwxm3fesnqqw9kxxz',
    BUDGET,
  ],
  [
    'gov_action1mmalzkcxpyn33t05hml2hxpwq0ffv6uu4mhe8sv7guz5nmm4afysqlmepzl',
    BUDGET,
  ],
  [
    'gov_action1n5sn54mgf47a7men2ryq6ppx88kta4wvenz2qkl4f9v6ppje8easqxwm88m',
    BUDGET,
  ],
  [
    'gov_action1f9da8n2yaf4updxzmwc7fnw8ug2gwnpvqays5n3yw6nz0mu3z2qqq6ggge9',
    BUDGET,
  ],
  [
    'gov_action13836fuy3yttxn4hkeqka398q9qnwsjtmul4sxc3nht7qae8uvejsqm7ukh8',
    BUDGET,
  ],
  [
    'gov_action1jr84r96lnsvu9yd6c0jhxe9gj5r7vnd2pgkntc6klplxdpyzz4tqqc9uldx',
    BUDGET,
  ],
  [
    'gov_action1u4jrcvlkppjzuv5j9z5ksacwtvv77h6glu0knpcjut8gvjjfu0cqqt3alsy',
    BUDGET,
  ],
  [
    'gov_action13a2dqgwxum7d6kjfprcs57cf9733ek2dkt5qnuhqd4ll5ntcwu7sqluwkxd',
    BUDGET,
  ],
  [
    'gov_action15ce4qnwug759939wqv782pvh6qg68khspg8kh02gmex99mcsytwqqqr7jkr',
    BUDGET,
  ],
  // Catalyst managing entity: "greater than 50% of the active DRep voting stake votes YES"
  [
    'gov_action1k5vwlfrxtyusd2ec37tckd54gjvqn2kd72xj4t6wkkapdv7zfg0qq468n2r',
    { basis: 'proposal', drep: 50 },
  ],
];
const INFO_RULES = new Map<string, InfoRule>(
  MAINNET_INFO_RULES.map(([id, rule]) => [actionRef(id), rule]),
);

/** An off-chain poll bar: Yes over Yes + No of participating DRep stake. */
export interface PollThreshold {
  percent: number;
  comparison: 'gt' | 'gte';
}

/**
 * Ekklesia poll thresholds by `group/cycle`, from each cycle's published
 * process: Intersect 2025 counted over 50% of participating DRep stake
 * (2025 budget Info Action anchor); 2026 asks at least 67% (Budget Process
 * Framework anchor, "equal or greater than 67% of participating stake").
 */
const POLL_THRESHOLDS: Readonly<Record<string, PollThreshold>> = {
  'intersect/2025-cardano-budget': { percent: 50, comparison: 'gt' },
  'intersect/cardano-budget-2026': { percent: 67, comparison: 'gte' },
};

/**
 * The Ekklesia poll threshold for a cycle. The cycle record's own value wins;
 * the hardcoded table fills it when the record has none or is malformed.
 */
export function pollThresholdFor(
  groupSlug: string,
  cycleSlug: string,
  stored: unknown,
): PollThreshold | null {
  if (
    stored &&
    typeof stored === 'object' &&
    typeof (stored as PollThreshold).percent === 'number' &&
    (stored as PollThreshold).percent >= 0 &&
    (stored as PollThreshold).percent <= 100 &&
    ['gt', 'gte'].includes((stored as PollThreshold).comparison)
  ) {
    const { percent, comparison } = stored as PollThreshold;
    return { percent, comparison };
  }
  return POLL_THRESHOLDS[`${groupSlug}/${cycleSlug}`] ?? null;
}

/** A cycle record's poll threshold with its basis, filled from the table. */
export function cyclePollThreshold<T extends PollThreshold & { basis: string }>(
  groupSlug: string,
  cycleSlug: string,
  stored: T | null,
): T | (PollThreshold & { basis: string }) | null {
  if (stored) return stored;
  const fallback = POLL_THRESHOLDS[`${groupSlug}/${cycleSlug}`];
  return fallback ? { ...fallback, basis: 'participating DRep stake' } : null;
}

/** The pass rule an Info Action carries, if any (mainnet only). */
export function infoActionRule(action: TallyAction): InfoRule | null {
  if (action.governance_type !== 'info_action') return null;
  if (process.env.CARDANO_NETWORK !== 'mainnet') return null;
  const ref = actionRef(action.id);
  if (ref === null) return null;
  return (
    INFO_RULES.get(ref) ?? (isMainnetNetChangeLimitAction(ref) ? NCL : null)
  );
}

/**
 * Fills `fallbackThreshold` on every row whose exact threshold is missing,
 * for open and closed actions alike. Rows that have no threshold at all stay
 * empty: info actions, DReps in bootstrap, and a committee in no-confidence.
 */
export function withDisplayThresholds(
  tally: GovernanceTally,
  action: TallyAction,
  context: TallyContext,
): GovernanceTally {
  if (action.governance_type === 'info_action') {
    // Info actions have no ledger threshold; NCLs, budgets and actions that
    // state their own pass rule get it from INFO_RULES.
    const rule = infoActionRule(action);
    if (!rule) return tally;
    return {
      ...tally,
      tallies: tally.tallies.map((row) => {
        const value =
          row.body === 'drep' &&
          !row.availability.includes('bootstrap_not_counted')
            ? rule.drep
            : row.body === 'committee'
              ? rule.committee
              : undefined;
        return value === undefined
          ? row
          : {
              ...row,
              fallbackThreshold: value,
              availability: [...row.availability, rule.basis],
            };
      }),
    };
  }
  const parameters: Record<string, unknown> = { ...FALLBACK_THRESHOLDS };
  for (const name of Object.keys(parameters))
    parameters[name] = fraction(context.parameters?.[name]) ?? parameters[name];
  const defaults: TallyContext = {
    ...context,
    parameters,
    committeeThreshold:
      fraction(context.committeeThreshold) ?? FALLBACK_COMMITTEE_THRESHOLD,
  };
  const update = parameterUpdate(action.governance_description);
  return {
    ...tally,
    tallies: tally.tallies.map((row) => {
      if (row.threshold !== null) return row;
      if (row.availability.includes('bootstrap_not_counted')) return row;
      let fallbackThreshold: number | null;
      if (row.body === 'committee') {
        // A known vacant (no-confidence) committee has no quorum to display.
        fallbackThreshold =
          context.committeeConfidence === 'no_confidence'
            ? null
            : thresholdFor(row.body, action, defaults, update);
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
        // DReps differ (67% vs 60%): show the stricter so it is never understated.
        fallbackThreshold =
          normal === null || noConfidence === null
            ? null
            : Math.max(normal, noConfidence);
      } else if (
        action.governance_type === 'parameter_change' &&
        row.body === 'drep'
      ) {
        // An unreadable update still needs a line: the strictest DRep group.
        fallbackThreshold =
          thresholdFor(row.body, action, defaults, update) ??
          Math.max(
            ...['network', 'economic', 'technical', 'gov'].map(
              (g) => (parameters[`dvt_p_p_${g}_group`] as number) * 100,
            ),
          );
      } else {
        fallbackThreshold = thresholdFor(row.body, action, defaults, update);
      }
      return fallbackThreshold === null ? row : { ...row, fallbackThreshold };
    }),
  };
}
