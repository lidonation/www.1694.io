import type { ProposalDetailInput } from 'src/actions-proposals/proposal-detail.contract';
import type {
  ProposalFigure,
  ProposalListRow,
} from 'src/actions-proposals/proposal-list.contract';
import { contractProgress } from 'src/actions-proposals/proposal-detail.contract';
import type { FigureSource } from 'src/funding-groups/cycle-summary.contract';
import type { ActionTreasury } from 'src/governance-actions/governance-action-record.types';
import {
  ENTITY_FIGURES,
  type EntityFigure,
  type EntityFigureName,
  type EntityFunds,
  type EntityMilestones,
  type NotAttributableReason,
} from './entity-funds.contract';

/** One proposal's or one action's figure, already in lovelace. */
export type PartFigure =
  | {
      availability: 'measured' | 'reported';
      lovelace: bigint;
      readAt: string;
      /** The group's own report; null for a chain read. */
      source: FigureSource | null;
      /** Only a verified chain read may make a total a true zero. */
      verified: boolean;
    }
  | { availability: 'not published' }
  | { availability: 'not attributable'; reason: NotAttributableReason };

export type PartMilestones = Omit<EntityMilestones, 'kind'> & {
  availability: 'milestones';
};

export type FundsPart = {
  awarded: PartFigure;
  distributed: PartFigure | PartMilestones;
  returned: PartFigure;
};

export type SuppliedFigure = {
  figure: EntityFigureName;
  amountLovelace: string;
  recordedOn: string;
};

const notPublished = { availability: 'not published' } as const;

/** Exact decimal ADA to lovelace; the published figures carry at most six places. */
export function adaToLovelace(value: number): bigint {
  const [whole, fraction = ''] = value.toFixed(6).split('.');
  return BigInt(whole + fraction.padEnd(6, '0'));
}

type MeasuredFigure = Extract<ProposalFigure, { value: number }>;

function fromMeasured(figure: MeasuredFigure): PartFigure {
  return {
    availability: figure.availability,
    lovelace: adaToLovelace(figure.value),
    readAt: figure.source.readAt,
    source: figure.availability === 'reported' ? figure.source : null,
    verified: figure.availability === 'measured' && figure.mark === 'verified',
  };
}

export function fromProposalFigure(
  figure: ProposalFigure | { availability: 'not published'; reason: string },
): PartFigure {
  return 'value' in figure ? fromMeasured(figure) : notPublished;
}

export function fromReturnFigure(
  figure: ProposalDetailInput['returned'] | undefined,
): PartFigure {
  if (!figure) return notPublished;
  if (figure.availability === 'not attributable')
    return {
      availability: 'not attributable',
      reason:
        figure.scope === 'cycle'
          ? 'return-shared-by-cycle'
          : 'return-shared-by-group',
    };
  return 'value' in figure ? fromMeasured(figure) : notPublished;
}

function fromProgress(
  progress: ReturnType<typeof contractProgress>,
): PartMilestones | typeof notPublished | null {
  if (progress.mode !== 'milestones') return null;
  // Each action behind a shared project would count its milestones again.
  if (progress.contracts.some((c) => c.sharedWith?.length)) return notPublished;
  if (progress.completed === null || progress.total === null)
    return notPublished;
  return {
    availability: 'milestones',
    completed: progress.completed,
    total: progress.total,
    contracts: progress.contracts,
  };
}

/** The figures of one off-chain proposal row, by the rules its own page uses. */
export function proposalPart(row: ProposalListRow): FundsPart {
  const progress = contractProgress(
    row.detail?.contracts ?? [],
    row.detail?.adaParts,
  );
  return {
    awarded: fromProposalFigure(row.awarded),
    distributed: fromProgress(progress) ?? fromProposalFigure(row.paid),
    returned: fromReturnFigure(row.detail?.returned),
  };
}

/**
 * The figures of one treasury withdrawal, from the action record's own treasury block.
 * Before enactment nothing was withdrawn, so the chain shows none distributed or returned.
 */
export function actionPart(
  treasury: ActionTreasury,
  readAt: string,
): FundsPart {
  const chainZero: PartFigure = {
    availability: 'measured',
    lovelace: 0n,
    readAt,
    source: null,
    verified: true,
  };
  const milestones = treasury.distribution
    ? fromProgress(treasury.distribution)
    : null;
  return {
    awarded:
      treasury.awarded.availability === 'measured'
        ? {
            availability: 'measured',
            lovelace: BigInt(treasury.awarded.amountLovelace),
            readAt,
            source: null,
            verified: true,
          }
        : notPublished,
    distributed:
      milestones ??
      (treasury.distributed === null
        ? chainZero
        : fromProposalFigure(treasury.distributed)),
    returned:
      treasury.returned === null
        ? chainZero
        : fromReturnFigure(treasury.returned),
  };
}

const sharedFigure: PartFigure = {
  availability: 'not attributable',
  reason: 'shared-between-entities',
};
/** An action or proposal tied to more than one entity cannot be split between them. */
export const sharedPart: FundsPart = {
  awarded: sharedFigure,
  distributed: sharedFigure,
  returned: sharedFigure,
};

const oldest = (dates: string[]) => [...dates].sort()[0];

const isShared = (p: { availability: string; reason?: string }) =>
  p.availability === 'not attributable' &&
  p.reason === 'shared-between-entities';

/**
 * Shared actions cannot be split, so they are left out of the sum and counted beside it.
 * Only when every part is shared does the total stay "not attributable".
 */
function withoutShared<P extends { availability: string; reason?: string }>(
  parts: P[],
): { own: P[]; shared: number } {
  const own = parts.filter((p) => !isShared(p));
  return { own, shared: parts.length - own.length };
}

function noteShared<T extends EntityFigure | EntityMilestones>(
  figure: T,
  shared: number,
): T {
  // A total that is itself missing has nothing beside it to note.
  if (
    !shared ||
    figure.kind === 'not published' ||
    figure.kind === 'not attributable'
  )
    return figure;
  return { ...figure, excludesShared: shared };
}

function total(parts: PartFigure[]): EntityFigure {
  if (!parts.length) return { kind: 'not published' };
  if (parts.some((p) => p.availability === 'not published'))
    return { kind: 'not published' };
  const { own, shared } = withoutShared(parts);
  if (shared && own.length) return noteShared(total(own), shared);
  const split = parts.find((p) => p.availability === 'not attributable');
  if (split) return { kind: 'not attributable', reason: split.reason };
  const amounts = parts as Extract<PartFigure, { lovelace: bigint }>[];
  const sum = amounts.reduce((s, p) => s + p.lovelace, 0n);
  const readAt = oldest(amounts.map((p) => p.readAt));
  const reports = amounts.flatMap((p) => (p.source ? [p.source] : []));
  if (!reports.length) {
    if (sum > 0n)
      return {
        kind: 'amount',
        amount: sum.toString(),
        source: { kind: 'on chain', readAt },
      };
    return amounts.every((p) => p.verified)
      ? { kind: 'zero', amount: '0', source: { kind: 'on chain', readAt } }
      : { kind: 'not published' };
  }
  return {
    kind: 'amount',
    amount: sum.toString(),
    source: {
      kind: 'reported',
      reports: [
        ...new Map(reports.map((r) => [JSON.stringify(r), r])).values(),
      ],
      readAt,
    },
  };
}

function distributedTotal(
  parts: FundsPart['distributed'][],
): EntityFigure | EntityMilestones {
  const contracts = parts.filter((p) => p.availability === 'milestones');
  if (!contracts.length) return total(parts as PartFigure[]);
  if (parts.some((p) => p.availability === 'not published'))
    return { kind: 'not published' };
  const { own, shared } = withoutShared(parts);
  if (shared && own.length) return noteShared(distributedTotal(own), shared);
  const split = parts.find((p) => p.availability === 'not attributable');
  if (split) return { kind: 'not attributable', reason: split.reason };
  if (contracts.length !== parts.length)
    return { kind: 'not attributable', reason: 'mixed-currencies' };
  return {
    kind: 'milestones',
    completed: contracts.reduce((s, p) => s + p.completed, 0),
    total: contracts.reduce((s, p) => s + p.total, 0),
    contracts: contracts.flatMap((p) => p.contracts),
  };
}

/**
 * An entity's three totals. One unpublished part makes the total unpublished rather than
 * the sum of the others. The entity's own figure fills only a total nobody else published.
 */
export function entityFunds(
  parts: FundsPart[],
  supplied: SuppliedFigure[] = [],
  groups: string[] = [],
): EntityFunds {
  if (groups.length) return { kind: 'on group page', groups };
  const funds = {
    awarded: total(parts.map((p) => p.awarded)),
    distributed: distributedTotal(parts.map((p) => p.distributed)),
    returned: total(parts.map((p) => p.returned)),
  };
  for (const name of ENTITY_FIGURES) {
    const own = supplied.find((s) => s.figure === name);
    if (own && funds[name].kind === 'not published')
      funds[name] = {
        kind: 'amount',
        amount: BigInt(own.amountLovelace).toString(),
        source: { kind: 'entity', recordedOn: own.recordedOn },
      };
  }
  return { kind: 'figures', ...funds };
}
