import {
  contractProgress,
  type ContractSnapshot,
  type ProposalDetailInput,
} from '../actions-proposals/proposal-detail.contract';
import type {
  ProposalFigure,
  ProposalListRow,
} from '../actions-proposals/proposal-list.contract';
import { sundaeProjectUrl } from '../actions-proposals/sundae-project-url';
import {
  LOVELACE,
  adaNumber,
  assetOf,
  chainSource,
  combineReadings,
  contractFigures,
  decimalAmount,
  flowOf,
  readingOf,
  readingReason,
  type ContractFigures,
  type Reading,
} from './contract-figures';
import { projectEvidence, type SundaeReading } from './milestone-evidence';
import type { TreasuryProject, TreasuryRecord } from './treasury-record.reader';

/** What the figures of an action rest on; every page state follows from this and the reading. */
export type DistributionBasis =
  | 'project'
  | 'contract'
  | 'wallet'
  | 'unmatched'
  | 'unknown-contract'
  | 'not-enacted';

/** An action is itself the award, so its figures are never "not awarded" and always apply. */
type ActionFigure = Exclude<
  ProposalFigure,
  { availability: 'not awarded' | 'not applicable' }
>;

export interface ActionDistribution {
  basis: DistributionBasis;
  reading: Reading | null;
  contracts: ContractSnapshot[];
  adaParts?: ProposalDetailInput['adaParts'];
  /** The matched contracts as a whole, for an action tracked at contract level only. */
  wholeContracts: ContractFigures[];
  /** Why there is no project to show. Null for a project that could be read. */
  reason: string | null;
  paid: ActionFigure;
  noMatchedContract: ActionFigure;
  returned: ProposalDetailInput['returned'];
}

/** Could not be read, which another run may fix. */
const unread = (reason: string) => ({
  availability: 'not imported' as const,
  reason,
});
/** Read, but there is no such figure. */
const missing = (reason: string) => ({
  availability: 'not published' as const,
  reason,
});
const MATCHED =
  'Read from the chain. 1694.io matched this governance action to the project; the chain does not name one for the other.';
const SHARED =
  'It pays for several governance actions together, so its figures are not this action’s alone.';
const SCANNED = 'Every transaction of the matched treasury contracts.';

const noProject: Record<Exclude<DistributionBasis, 'project'>, string> = {
  contract:
    'This action is tracked at contract level. No vendor project is published for it.',
  wallet: 'Paid to an ordinary wallet. No milestones are published.',
  unmatched: 'This action has not been matched to a project.',
  'unknown-contract': 'We do not recognise this contract yet.',
  'not-enacted': 'This action has not been enacted, so nothing has been paid.',
};

/** The contracts whose returns belong to one funding cycle as a whole. */
export const CYCLE_CONTRACTS: Readonly<Record<string, readonly string[]>> = {
  'intersect/2025-cardano-budget': [
    '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619',
  ],
  'intersect/cardano-budget-2026': [
    '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e',
  ],
  'amaru/amaru-treasury-withdrawal-2025': [
    '75310aa236524e241ff5f526bf3f7f5e164646579de9b600c080ec6e',
    '9475c9888c3d8e6f9a7413635eeea2ca9a29e4793c76b012e51d7974',
    'e1d184ed90975f51bb98e54bd9405f8b832609141d799ec62f7a9e0d',
    '92dcbba772cb2bd720d60ebb2653957fa35e17e6d82284095deb06a7',
    'b1a064e7aa84e2420bcbf3a446b8868800fcde674eba6cec4c452f07',
  ],
  'amaru/amaru-treasury-withdrawal-2026': [
    '38c627d45835744a2d6c727124f2b5852e5564aeab3f608e0e84ea6d',
    'bd7d70eff456af39f86e708fb634b7b69edf5c2aafae7a422f905f5c',
    '1e1ee91b8e2bddc9d583d92fd1ba5ea47b8a3e62c1eacb0ec799b99b',
    '7d275cf8c09fd91e73879993ef13cb73915196478d5e3777992f9888',
    'def2913d56acc4c81de20b7b5039e10ceb261c79ed968dc526596638',
  ],
};

/** Actions other than this one that the same project pays for. */
const alsoPays = (
  record: TreasuryRecord,
  project: TreasuryProject,
  ref: string,
) =>
  record.sharing
    .filter(
      (s) =>
        s.instanceId === project.instanceId &&
        s.projectId === project.projectId &&
        s.ref !== ref,
    )
    .map((s) => s.ref);

type ProjectMoney = Pick<TreasuryProject, 'flows' | 'milestones'>;

/** `cancelled` comes from what went back to the contract, not from milestone rows (#864). */
export function projectParts(project: ProjectMoney, unit: string) {
  const left = (state: 'scheduled' | 'paused') =>
    project.milestones
      .filter((m) => m.state === state && m.asset === unit)
      .reduce((sum, m) => sum + BigInt(m.amount), 0n);
  return {
    paid: flowOf(project.flows, 'paid', unit),
    scheduled: left('scheduled'),
    paused: left('paused'),
    cancelled: flowOf(project.flows, 'cancelled', unit),
  };
}
export const projectAda = (project: ProjectMoney) =>
  projectParts(project, LOVELACE);
export type AdaParts = ReturnType<typeof projectAda>;
export const addParts = (parts: readonly AdaParts[]): AdaParts =>
  parts.reduce(
    (sum, part) => ({
      paid: sum.paid + part.paid,
      scheduled: sum.scheduled + part.scheduled,
      paused: sum.paused + part.paused,
      cancelled: sum.cancelled + part.cancelled,
    }),
    { paid: 0n, scheduled: 0n, paused: 0n, cancelled: 0n },
  );
export const partsTotal = ({ paid, scheduled, paused, cancelled }: AdaParts) =>
  paid + scheduled + paused + cancelled;
const adaPartNumbers = (parts: AdaParts) => ({
  paid: adaNumber(parts.paid),
  scheduled: adaNumber(parts.scheduled),
  paused: adaNumber(parts.paused),
  cancelled: adaNumber(parts.cancelled),
});

/** The assets a project pays in. Beside another asset, ada is only the minimum an output needs. */
export const paysIn = (project: Pick<TreasuryProject, 'milestones'>) => {
  const assets = new Set(project.milestones.map((m) => m.asset));
  const others = [...assets].filter((asset) => asset !== LOVELACE).sort();
  return others.length ? others : [LOVELACE];
};
export const paysAdaOnly = (project: TreasuryProject) =>
  paysIn(project)[0] === LOVELACE;

function contractSnapshot(
  record: TreasuryRecord,
  project: TreasuryProject,
  ref: string,
  readAt: string,
): ContractSnapshot {
  const sharedWith = alsoPays(record, project, ref);
  return {
    id: project.projectId,
    instance: project.instanceId,
    onSundae: project.onSundae,
    title: project.title,
    kindOfWork: project.kindOfWork,
    currency: paysIn(project)
      .map((asset) => assetOf(asset).ticker)
      .join(', '),
    source: chainSource(record, [project.instanceId], readAt),
    link: 'matched',
    note: sharedWith.length ? `${MATCHED} ${SHARED}` : MATCHED,
    sharedWith,
    ...(paysAdaOnly(project)
      ? { parts: adaPartNumbers(projectAda(project)) }
      : {}),
    milestones: project.milestones.map((m) => {
      const { ticker, decimals } = assetOf(m.asset);
      return {
        id: m.label ?? String(m.position),
        position: m.position,
        asset: ticker,
        amount: decimalAmount(BigInt(m.amount), decimals),
        state: m.state,
        claimFrom: new Date(m.claimFrom).toISOString(),
        changedAt: new Date(m.changedAt).toISOString(),
        txHash: m.changedTx,
      };
    }),
  };
}

function returnsOf(
  record: TreasuryRecord,
  instanceIds: readonly string[],
  ref: string,
  awarded: bigint | null,
  readAt: string,
): ProposalDetailInput['returned'] {
  const contracts = record.contracts.filter((c) =>
    instanceIds.includes(c.instanceId),
  );
  const sum = (kind: 'returned' | 'withdrawal') =>
    contracts.reduce((all, c) => all + flowOf(c.flows, kind), 0n);
  const total = sum('returned');
  const figure = {
    availability: 'measured' as const,
    value: adaNumber(total),
    unit: 'ADA' as const,
    source: chainSource(record, instanceIds, readAt),
    mark: 'verified' as const,
    note: 'Donations to the Cardano treasury made by the contracts.',
    scanned: SCANNED,
  };
  // Only this action ever paid these contracts. Its award has to cover all they
  // received, or a withdrawal that nobody has matched yet paid them too.
  const alone =
    contracts.every((c) => c.actions.every((a) => a === ref)) &&
    awarded !== null &&
    sum('withdrawal') <= awarded;
  if (!total || alone) return figure;
  return {
    availability: 'not attributable',
    reason:
      'Returns leave a treasury contract that several actions share, so the chain does not say which action they belong to.',
    // A contract can also pay for actions outside the cycle that owns it.
    scope: record.cycles.some(
      (c) =>
        c.ref === ref &&
        instanceIds.every((id) => CYCLE_CONTRACTS[c.cycle]?.includes(id)),
    )
      ? 'cycle'
      : 'group',
    figure,
  };
}

/** One action's figures, the same for every page that shows them. */
export function actionDistribution(
  record: TreasuryRecord,
  ref: string,
  { awarded, enacted }: { awarded: bigint | null; enacted: boolean },
): ActionDistribution {
  const matches = record.matches.filter((m) => m.ref === ref);
  const instanceIds = [
    ...new Set(matches.flatMap((m) => (m.instanceId ? [m.instanceId] : []))),
  ];
  const reading = combineReadings(
    instanceIds.map((id) => readingOf(record, id)),
  );
  let basis: DistributionBasis = matches[0]?.tracking ?? 'unmatched';
  if (!matches.length && !enacted) basis = 'not-enacted';
  else if (!matches.length && record.unknown.includes(ref))
    basis = 'unknown-contract';
  const without = (figure: {
    availability: 'not imported' | 'not published';
    reason: string;
  }): ActionDistribution => ({
    basis,
    reading,
    contracts: [],
    wholeContracts: [],
    reason: figure.reason,
    paid: figure,
    noMatchedContract: figure,
    returned: figure,
  });

  const whole =
    basis === 'contract'
      ? instanceIds.map((id) => contractFigures(record, id))
      : [];
  const problem = reading && readingReason(reading);
  if (problem) return { ...without(unread(problem)), wholeContracts: whole };
  if (!reading?.readAt)
    return without(missing(noProject[basis as keyof typeof noProject]));
  const { readAt } = reading;
  const returned = returnsOf(record, instanceIds, ref, awarded, readAt);
  if (basis !== 'project')
    return {
      ...without(missing(noProject[basis])),
      wholeContracts: whole,
      returned,
    };

  const projects = matches.map((match) =>
    record.projects.filter(
      (p) =>
        p.instanceId === match.instanceId && p.projectId === match.projectId,
    ),
  );
  if (projects.some((found) => found.length !== 1))
    return {
      ...without(unread('A matched project was not found in its contract.')),
      returned,
    };
  const found = projects.flat();
  const contracts = found.map((p) => contractSnapshot(record, p, ref, readAt));
  const base = {
    basis,
    reading,
    contracts,
    wholeContracts: whole,
    reason: null,
    returned,
  };
  if (!found.every(paysAdaOnly)) {
    const reason =
      'This project is paid in a stablecoin, so its progress is the milestones completed, not an ada amount.';
    return {
      ...base,
      paid: missing(reason),
      noMatchedContract: missing(reason),
    };
  }
  const parts = addParts(found.map(projectAda));
  const source = chainSource(record, instanceIds, readAt);
  const measured = (value: bigint, note: string): ActionFigure => ({
    availability: 'measured',
    value: adaNumber(value),
    unit: 'ADA',
    source,
    mark: 'verified',
    note,
  });
  const shared = contracts.some((c) => c.sharedWith?.length);
  const adaParts = {
    ...adaPartNumbers(parts),
    source,
    note: shared ? `${MATCHED} ${SHARED}` : MATCHED,
  };
  if (shared) {
    const reason =
      'This project pays for several actions together, so its amounts are not one action’s own.';
    return {
      ...base,
      adaParts,
      paid: missing(reason),
      noMatchedContract: missing(reason),
    };
  }
  const left = awarded === null ? null : awarded - partsTotal(parts);
  return {
    ...base,
    adaParts,
    paid: measured(parts.paid, MATCHED),
    noMatchedContract:
      left === null || left < 0n
        ? missing('The award and its matched projects cannot be compared.')
        : measured(
            left,
            'The award minus its matched projects. It includes fees and money still in the contract, and is not evidence of a payment.',
          ),
  };
}

/** The distribution block, word for word the same on the proposal and action endpoints. */
export function publicDistribution(
  live: ActionDistribution,
  /** Null while Sundae has never been read. */
  sundae: SundaeReading | null,
) {
  const { contracts, adaParts, reason, basis, reading, wholeContracts } = live;
  return {
    ...contractProgress(
      contracts.map(({ onSundae, ...contract }) => ({
        ...contract,
        projectUrl: sundaeProjectUrl({ ...contract, onSundae }),
        evidence: sundae && projectEvidence(sundae, contract),
      })),
      adaParts,
      reason ?? undefined,
    ),
    basis,
    reading,
    wholeContracts,
  };
}

/** Puts the chain's figures in place of whatever a stored proposal row says was paid. */
export function withChainFigures(
  row: ProposalListRow,
  record: TreasuryRecord,
): ProposalListRow {
  const live = rowDistribution(row, record);
  if (!live) return row;
  return {
    ...row,
    paid: live.paid,
    detail: {
      legacyIds: [],
      completed: false,
      administrator: null,
      ...row.detail,
      sources: [
        ...(row.detail?.sources ?? []),
        ...live.contracts.map((c) => c.source),
      ],
      contracts: live.contracts,
      adaParts: live.adaParts,
      noMatchedContract: live.noMatchedContract,
      returned: live.returned,
    },
  };
}

/** Only a withdrawal on the tracked network has figures to read. */
export const trackedRef = ({ action }: Pick<ProposalListRow, 'action'>) =>
  action &&
  /treasury/i.test(action.type) &&
  (action.network ?? 'mainnet') === 'mainnet'
    ? action.id
    : null;

export function rowDistribution(
  row: ProposalListRow,
  record: TreasuryRecord,
): ActionDistribution | null {
  const ref = trackedRef(row);
  if (!ref) return null;
  return actionDistribution(record, ref, {
    awarded:
      'value' in row.awarded
        ? BigInt(Math.round(row.awarded.value * 1_000_000))
        : null,
    enacted: row.action.status === 'enacted',
  });
}
