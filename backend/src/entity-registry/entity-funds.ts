import {
  agreementPaid,
  type Agreement,
} from 'src/actions-proposals/agreement.contract';
import type {
  ContractSnapshot,
  ProposalDetailInput,
} from 'src/actions-proposals/proposal-detail.contract';
import type {
  ProposalFigure,
  ProposalListRow,
} from 'src/actions-proposals/proposal-list.contract';
import { contractProgress } from 'src/actions-proposals/proposal-detail.contract';
import { sundaeProjectUrl } from 'src/actions-proposals/sundae-project-url';
import type { FigureSource } from 'src/funding-groups/cycle-summary.contract';
import type { ActionTreasury } from 'src/governance-actions/governance-action-record.types';
import {
  decimalAmount,
  type ContractFigures,
} from 'src/treasury-contracts/contract-figures';
import {
  ENTITY_FIGURES,
  type EntityFigure,
  type EntityFigureName,
  type EntityFunds,
  type EntityMilestones,
  type EntitySharedProject,
  type EntityUsdmPayments,
  type NotAttributableReason,
  type AwardedTotals,
  type AwardItem,
  type AwardsGap,
  type AwardSource,
  type TokenAmount,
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

/** One vendor project behind an action or proposal. */
export type PaidProject = {
  contract: ContractSnapshot;
  /** A project that pays in stablecoins also counts its milestones. */
  paid:
    | { lovelace: bigint }
    | { tokens: TokenAmount[]; completed: number; total: number };
  /** Its action went to several entities. */
  received?: 'together';
};
export type PartProjects = {
  availability: 'projects';
  projects: PaidProject[];
};

export type FundsPart = {
  awarded: PartFigure;
  distributed: PartFigure | PartProjects;
  returned: PartFigure;
  /** The contracts of an action tracked as a whole, with every action that paid them. */
  contracts?: { figures: ContractFigures; actions: string[] }[];
  /** The action or proposal it was read from. */
  from?: AwardSource;
};

/** Whether an action is this entity's alone. */
export type OwnsAction = (ref: string) => boolean;

export type SuppliedFigure = {
  figure: EntityFigureName;
  amountLovelace: string;
  recordedOn: string;
};

/** An agreement paid in USDM. It has no ada figure, so it is no part of the ada totals. */
export type UsdmAgreement = {
  agreement: Pick<Agreement, 'total' | 'payments' | 'source'>;
  /** Other entities are tied to it too. */
  shared: boolean;
  from?: AwardSource;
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

/** Exact sum of two decimal strings. */
export function addDecimals(a: string, b: string): string {
  const places = Math.max(...[a, b].map((n) => n.split('.')[1]?.length ?? 0));
  const scaled = (n: string) => {
    const [whole, fraction = ''] = n.split('.');
    return BigInt(whole + fraction.padEnd(places, '0'));
  };
  const digits = (scaled(a) + scaled(b)).toString().padStart(places + 1, '0');
  const cut = digits.length - places;
  const fraction = digits.slice(cut).replace(/0+$/, '');
  return digits.slice(0, cut) + (fraction && `.${fraction}`);
}

export function addTokens(amounts: readonly TokenAmount[]): TokenAmount[] {
  const sums = new Map<string, string>();
  for (const { ticker, amount } of amounts)
    sums.set(ticker, addDecimals(sums.get(ticker) ?? '0', amount));
  return [...sums]
    .map(([ticker, amount]) => ({ ticker, amount }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

function paidProject(contract: ContractSnapshot): PaidProject | null {
  const progress = contractProgress([contract]);
  if (progress.mode === 'ada')
    return (
      progress.parts && {
        contract,
        paid: { lovelace: adaToLovelace(progress.parts.paid) },
      }
    );
  if (progress.mode !== 'milestones' || progress.total === null) return null;
  return {
    contract,
    paid: {
      tokens: addTokens([
        // An asset it pays in but has not paid yet is a true zero.
        ...contract.currency
          .split(', ')
          .map((ticker) => ({ ticker, amount: '0' })),
        // Ada beside a stablecoin is only the minimum its output needs.
        ...contract.milestones
          .filter(({ state, asset }) => state === 'paid' && asset !== 'ADA')
          .map(({ asset, amount }) => ({ ticker: asset, amount })),
      ]),
      completed: progress.completed,
      total: progress.total,
    },
  };
}

/** The projects behind a figure. Null when it does not come from tracked projects. */
function fromContracts(
  contracts: readonly ContractSnapshot[],
): PartProjects | typeof notPublished | null {
  if (!contracts.length || contracts.some((c) => !c.instance)) return null;
  const projects = contracts.map(paidProject);
  return projects.every((project) => project !== null)
    ? { availability: 'projects', projects }
    : notPublished;
}

/** The figures of one off-chain proposal row, by the rules its own page uses. */
export function proposalPart(row: ProposalListRow): FundsPart {
  return {
    awarded: fromProposalFigure(row.awarded),
    distributed:
      fromContracts(row.detail?.contracts ?? []) ??
      fromProposalFigure(row.paid),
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
      fromContracts(treasury.distribution?.contracts ?? []) ??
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
export const sharedPart = (part?: FundsPart): FundsPart => ({
  awarded: sharedFigure,
  distributed:
    part?.distributed.availability === 'projects'
      ? {
          ...part.distributed,
          projects: part.distributed.projects.map((project) => ({
            ...project,
            received: 'together',
          })),
        }
      : sharedFigure,
  returned: sharedFigure,
});

const oldest = (dates: string[]) => [...dates].sort()[0];

const isShared = (p: { availability: string; reason?: string }) =>
  p.availability === 'not attributable' &&
  p.reason === 'shared-between-entities';

/**
 * Shared actions cannot be split, so they are left out of the sum and counted beside it.
 * Only when every part is shared does the total stay "not attributable".
 */
function withoutShared(parts: PartFigure[]): {
  own: PartFigure[];
  shared: number;
} {
  const own = parts.filter((p) => !isShared(p));
  return { own, shared: parts.length - own.length };
}

function noteShared(figure: EntityFigure, shared: number): EntityFigure {
  // A total that is itself missing has nothing beside it to note.
  if (
    !shared ||
    figure.kind === 'not published' ||
    figure.kind === 'not attributable'
  )
    return figure;
  return { ...figure, excludesShared: shared };
}

const distinctSources = (sources: FigureSource[]) => [
  ...new Map(sources.map((s) => [JSON.stringify(s), s])).values(),
];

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
      reports: distinctSources(reports),
      readAt,
    },
  };
}

/** Each project once, split into the entity's own and those it shares. */
function projectsOf(parts: FundsPart['distributed'][], owns: OwnsAction) {
  const projects = new Map<string, PaidProject>();
  for (const part of parts)
    if (part.availability === 'projects')
      for (const project of part.projects) {
        const { instance, id } = project.contract;
        const key = `${instance} ${id}`;
        if (!projects.get(key)?.received) projects.set(key, project);
      }
  const all = [...projects.values()];
  const isOwn = ({ received, contract }: PaidProject) =>
    !received && (contract.sharedWith ?? []).every(owns);
  return {
    own: all.filter(isOwn),
    shared: all.filter((project) => !isOwn(project)),
  };
}

function sharedProject(project: PaidProject): EntitySharedProject {
  const { contract, paid } = project;
  return {
    id: contract.id,
    title: contract.title ?? null,
    url: sundaeProjectUrl(contract) ?? null,
    paid:
      'tokens' in paid
        ? paid.tokens
        : [{ ticker: 'ADA', amount: decimalAmount(paid.lovelace, 6) }],
    readAt: contract.source.readAt,
  };
}

function distributedTotal(
  parts: FundsPart['distributed'][],
  { own, shared }: ReturnType<typeof projectsOf>,
): EntityFigure | EntityMilestones {
  if (parts.some((p) => p.availability === 'not published'))
    return { kind: 'not published' };
  const others = withoutShared(
    parts.filter((p) => p.availability !== 'projects'),
  );
  if (!own.length && !others.own.length && shared.length)
    return { kind: 'not attributable', reason: 'shared-project' };
  const inAda = own.flatMap(({ contract, paid }): PartFigure[] =>
    'lovelace' in paid
      ? [
          {
            availability: 'measured',
            lovelace: paid.lovelace,
            readAt: contract.source.readAt,
            source: null,
            verified: true,
          },
        ]
      : [],
  );
  const inTokens = own.flatMap(({ contract, paid }) =>
    'tokens' in paid ? [{ contract, ...paid }] : [],
  );
  const repeated = own.filter((p) => p.contract.sharedWith?.length).length;
  const notes = {
    ...(others.shared ? { excludesShared: others.shared } : {}),
    ...(repeated ? { countedOnce: repeated } : {}),
  };
  const tokens = addTokens(inTokens.flatMap((p) => p.tokens));
  const tokenDates = inTokens.map(({ contract }) => contract.source.readAt);
  const isZero = (p: PartFigure) =>
    p.availability === 'measured' && p.verified && !p.lovelace;
  if (inTokens.length && !inAda.length && others.own.every(isZero))
    return {
      kind: 'milestones',
      completed: inTokens.reduce((s, p) => s + p.completed, 0),
      total: inTokens.reduce((s, p) => s + p.total, 0),
      readAt: oldest(tokenDates),
      contracts: inTokens.map(({ contract }) => contract),
      tokens,
      ...notes,
    };
  const ada = total(
    inAda.length || others.own.length
      ? [...others.own, ...inAda]
      : (parts as PartFigure[]),
  );
  if (ada.kind !== 'amount' && ada.kind !== 'zero') return ada;
  if (!inTokens.length) return { ...ada, ...notes };
  if (ada.source.kind !== 'entity')
    ada.source.readAt = oldest([ada.source.readAt, ...tokenDates]);
  return { ...ada, tokens, ...notes };
}

function usdmPayments(agreements: UsdmAgreement[]): EntityUsdmPayments {
  const own = agreements.filter((a) => !a.shared).map((a) => a.agreement);
  if (!own.length)
    return { kind: 'not attributable', reason: 'shared-between-entities' };
  const shared = agreements.length - own.length;
  const sources = own.map(({ source }) => source);
  return {
    kind: 'amount',
    currency: 'USDM',
    amount: own.map((a) => String(agreementPaid(a))).reduce(addDecimals),
    source: {
      kind: 'reported',
      reports: distinctSources(sources),
      readAt: oldest(sources.map(({ readAt }) => readAt)),
    },
    ...(shared ? { excludesShared: shared } : {}),
  };
}

/** An agreement priced as a whole was awarded that price; otherwise, what it paid so far. */
const agreementAwarded = (agreement: UsdmAgreement['agreement']) =>
  Math.max(agreement.total ?? 0, agreementPaid(agreement));

/** Every award that `programAwards` adds up or leaves out. */
function programItems(
  parts: FundsPart[],
  supplied: string | null,
  agreements: UsdmAgreement[],
): AwardItem[] {
  const inAda = (amount: string) => ({ amount: { ticker: 'ADA', amount } });
  const adaAward = ({ awarded }: FundsPart) => {
    if ('lovelace' in awarded) return inAda(decimalAmount(awarded.lovelace, 6));
    const notCounted: AwardsGap =
      awarded.availability === 'not published' ? 'unpublished' : 'shared';
    return { ticker: 'ADA', notCounted };
  };
  const usdmAward = ({ agreement, shared }: UsdmAgreement) =>
    shared
      ? { ticker: 'USDM', notCounted: 'shared' as const }
      : {
          amount: {
            ticker: 'USDM',
            amount: String(agreementAwarded(agreement)),
          },
        };
  return [
    ...(supplied === null
      ? parts.flatMap((part) =>
          part.from ? [{ ...part.from, ...adaAward(part) }] : [],
        )
      : [{ kind: 'entity' as const, ...inAda(supplied) }]),
    ...agreements.flatMap((agreement) =>
      agreement.from ? [{ ...agreement.from, ...usdmAward(agreement) }] : [],
    ),
  ];
}

function programAwards(
  parts: FundsPart[],
  awarded: EntityFigure,
  agreements: UsdmAgreement[],
): AwardedTotals & { items?: AwardItem[] } {
  // The entity's own figure stands in for all of its ada awards.
  const supplied =
    awarded.kind === 'amount' && awarded.source.kind === 'entity';
  const figures = supplied ? [] : parts.map((p) => p.awarded);
  const ada = supplied
    ? BigInt(awarded.amount)
    : figures.reduce(
        (sum, f) => ('lovelace' in f ? sum + f.lovelace : sum),
        0n,
      );
  const missing: AwardsGap[] = [];
  if (figures.some((f) => f.availability === 'not published'))
    missing.push('unpublished');
  if (
    figures.some((f) => f.availability === 'not attributable') ||
    agreements.some((a) => a.shared)
  )
    missing.push('shared');
  const items = programItems(
    parts,
    supplied ? decimalAmount(ada, 6) : null,
    agreements,
  );
  return {
    totals: addTokens([
      ...(ada ? [{ ticker: 'ADA', amount: decimalAmount(ada, 6) }] : []),
      ...agreements
        .filter((a) => !a.shared)
        .map(({ agreement }) => ({
          ticker: 'USDM',
          amount: String(agreementAwarded(agreement)),
        })),
    ]),
    ...(missing.length ? { missing } : {}),
    ...(items.length ? { items } : {}),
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
  owns: OwnsAction = () => false,
  agreements: UsdmAgreement[] = [],
): EntityFunds {
  if (groups.length) return { kind: 'on group page', groups };
  const distributed = parts.map((p) => p.distributed);
  const projects = projectsOf(distributed, owns);
  const whole = parts
    .flatMap((p) => p.contracts ?? [])
    .filter(({ actions }) => actions.length && actions.every(owns))
    .map(({ figures }) => figures);
  const contracts = [...new Map(whole.map((c) => [c.instanceId, c])).values()];
  const funds = {
    awarded: total(parts.map((p) => p.awarded)),
    distributed: distributedTotal(distributed, projects),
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
  return {
    kind: 'figures',
    ...funds,
    awards: programAwards(parts, funds.awarded, agreements),
    ...(projects.shared.length
      ? { sharedProjects: projects.shared.map(sharedProject) }
      : {}),
    ...(contracts.length ? { contracts } : {}),
    ...(agreements.length ? { paidInUsdm: usdmPayments(agreements) } : {}),
    ...(agreements.length && !parts.length && !supplied.length
      ? { onlyUsdm: true }
      : {}),
  };
}
