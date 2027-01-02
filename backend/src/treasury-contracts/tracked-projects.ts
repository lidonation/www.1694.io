import { groupBy } from '../common/group-by';
import { contractName } from '../funding-groups/group-contracts';
import { partsTotal, paysIn, projectParts } from './action-distribution';
import {
  assetOf,
  decimalAmount,
  isAvailable,
  readingOf,
  readingReason,
} from './contract-figures';
import type {
  ListedProject,
  ListProjectsQuery,
  ProjectAmount,
  ProjectContract,
  ProjectEvent,
  ProjectFigures,
  ProjectMilestone,
  ProjectSummary,
  ProjectTotal,
} from './tracked-projects.contract';
import {
  CONTRACT_KEY_LENGTH,
  type TrackedProject,
  type TrackedRecord,
} from './tracked-projects.reader';
import type { AssetTotals } from './treasury-record.reader';

const iso = (time: string) => new Date(time).toISOString();

export const trackedContract = (
  record: TrackedRecord,
  instanceId: string,
): ProjectContract => ({
  key: instanceId.slice(0, CONTRACT_KEY_LENGTH),
  instanceId,
  name: contractName(
    instanceId,
    record.contracts.find((c) => c.instanceId === instanceId)?.label ?? null,
  ),
});

const keyOf = ({ instanceId, projectId }: TrackedProject) =>
  projectId === null
    ? null
    : `${instanceId.slice(0, CONTRACT_KEY_LENGTH)}:${projectId}`;

/** Each project with its key, which is null when it is missing or names two projects. */
export function withKeys(projects: readonly TrackedProject[]) {
  const byKey = groupBy(projects, keyOf);
  return projects.map((project) => {
    const key = keyOf(project);
    return { project, key: byKey.get(key)?.length === 1 ? key : null };
  });
}

/** What a project pays in first, then the ada that comes along with it. */
function unitsOf(project: TrackedProject): string[] {
  const all = new Set([
    ...paysIn(project),
    ...project.milestones.map((m) => m.asset),
    ...Object.values(project.flows).flatMap((totals) => Object.keys(totals)),
  ]);
  return [...all];
}

function totalOf(project: TrackedProject, unit: string): ProjectTotal {
  const { ticker, decimals } = assetOf(unit);
  const parts = projectParts(project, unit);
  const amount = (value: bigint) => decimalAmount(value, decimals);
  return {
    unit: ticker,
    setAside: amount(partsTotal(parts)),
    paid: amount(parts.paid),
    scheduled: amount(parts.scheduled),
    paused: amount(parts.paused),
    cancelled: amount(parts.cancelled),
  };
}

const amountsOf = (totals: AssetTotals): ProjectAmount[] =>
  Object.entries(totals)
    .map(([unit, value]) => {
      const { ticker, decimals } = assetOf(unit);
      return { unit: ticker, amount: decimalAmount(BigInt(value), decimals) };
    })
    .sort(
      (a, b) =>
        Number(a.unit === 'ADA') - Number(b.unit === 'ADA') ||
        a.unit.localeCompare(b.unit),
    );

/** One entry for each position: a milestone that pays in two assets has two rows. */
export function projectMilestones(project: TrackedProject): ProjectMilestone[] {
  const rows = groupBy(project.milestones, ({ position }) => position);
  return [...rows].map(([position, own]) => ({
    position,
    label: own[0].label,
    state: own[0].state,
    claimFrom: iso(own[0].claimFrom),
    changedAt: iso(own[0].changedAt),
    txHash: own[0].changedTx,
    amounts: amountsOf(
      Object.fromEntries(own.map(({ asset, amount }) => [asset, amount])),
    ),
  }));
}

/** A change that cancelled money is saved as both, and reads as the cancellation. */
export function projectHistory({ history }: TrackedProject): ProjectEvent[] {
  const cancelled = new Set(
    history.flatMap((h) => (h.event === 'cancelled' ? [h.txHash] : [])),
  );
  return history
    .filter((h) => h.event !== 'changed' || !cancelled.has(h.txHash))
    .map(({ event, txHash, at, amounts }) => ({
      event,
      at: iso(at),
      txHash,
      amounts: amounts && amountsOf(amounts),
    }));
}

function projectFigures(project: TrackedProject): ProjectFigures {
  const milestones = projectMilestones(project);
  const counts: ProjectFigures['milestones'] = {
    paid: 0,
    scheduled: 0,
    ready: 0,
    paused: 0,
    cancelled: 0,
    replaced: 0,
  };
  const now = new Date().toISOString();
  for (const { state, claimFrom } of milestones) {
    counts[state]++;
    if (state === 'scheduled' && claimFrom <= now) counts.ready++;
  }
  const claims = (kept: (m: ProjectMilestone) => boolean) =>
    milestones
      .filter(kept)
      .map((m) => m.claimFrom)
      .sort();
  return {
    paysIn: paysIn(project).map((unit) => assetOf(unit).ticker),
    totals: unitsOf(project).map((unit) => totalOf(project, unit)),
    milestones: counts,
    dates: {
      first: claims(() => true)[0] ?? null,
      next: claims((m) => m.state === 'scheduled')[0] ?? null,
      last:
        claims((m) => m.state !== 'cancelled' && m.state !== 'replaced').at(
          -1,
        ) ?? null,
    },
  };
}

export function projectSummary(
  record: TrackedRecord,
  project: TrackedProject,
  key: string | null,
): ProjectSummary {
  const reading = readingOf(record, project.instanceId);
  return {
    key,
    projectId: project.projectId,
    title: project.title,
    contract: trackedContract(record, project.instanceId),
    vendor: project.vendor,
    kindOfWork: project.kindOfWork,
    reading,
    figures: isAvailable(reading) ? projectFigures(project) : null,
    reason: readingReason(reading),
  };
}

type Filters = Pick<
  ListProjectsQuery,
  'q' | 'kind' | 'contract' | 'state' | 'sort' | 'dir' | 'currency'
> & {
  /** The current slug, `unknown` for projects without a vendor, or null for every project. */
  vendor: string | null;
};

const sortValues: Record<
  ListProjectsQuery['sort'],
  (row: ListedProject, currency: string) => string | number | null
> = {
  approved: (row) => row.approved?.epoch ?? null,
  name: (row) => row.title,
  'set-aside': (row, currency) => amountIn(row, currency, 'setAside'),
  paid: (row, currency) => amountIn(row, currency, 'paid'),
  'next-claim': (row) => row.figures?.dates.next ?? null,
  paused: (row) => row.figures?.milestones.paused ?? null,
  cancelled: (row) => row.figures?.milestones.cancelled ?? null,
};

/** Null for a project that is not paid in this currency, also when its payments carry ada. */
function amountIn(
  { figures }: ListedProject,
  currency: string,
  field: 'setAside' | 'paid',
): number | null {
  if (!figures?.paysIn.includes(currency)) return null;
  const total = figures.totals.find(({ unit }) => unit === currency);
  return total ? Number(total[field]) : null;
}

const byText = (a: string | null, b: string | null) =>
  a === null || b === null
    ? Number(a === null) - Number(b === null)
    : a.localeCompare(b, 'en');

/** Rows that match, in order. Rows without a value come last in both directions (spec 939). */
export function filterProjects(
  rows: readonly ListedProject[],
  { q, kind, vendor, contract, state, sort, dir, currency }: Filters,
): ListedProject[] {
  const words = q.toLowerCase();
  const ascending =
    (dir ?? (sort === 'name' || sort === 'next-claim' ? 'asc' : 'desc')) ===
    'asc';
  const value = (row: ListedProject) => sortValues[sort](row, currency);
  return rows
    .filter(
      (row) =>
        [row.title, row.projectId, row.vendor?.name].some((text) =>
          (text ?? '').toLowerCase().includes(words),
        ) &&
        (!kind || (row.kindOfWork ?? 'unreviewed') === kind) &&
        (vendor === null || (row.vendor?.slug ?? 'unknown') === vendor) &&
        (!contract || row.contract.key === contract) &&
        (!state || (row.figures?.milestones[state] ?? 0) > 0),
    )
    .sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      if (x === null || y === null) {
        if (x !== y) return x === null ? 1 : -1;
      } else {
        const order =
          typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y), 'en');
        if (order) return ascending ? order : -order;
      }
      return byText(a.title, b.title) || byText(a.key, b.key);
    });
}
