import { z } from 'zod';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { instant } from '@/lib/valueFormatters';

// The contract of GET /entities/:slug/body-of-work (#890), mirrored from
// backend/src/entity-registry/entity-body-of-work.contract.ts.
export const awardSources = [
  'cardano-treasury',
  'intersect-grants',
  'alphagrowth',
  'cardano-builder-dao',
  'amaru',
  'project-catalyst',
] as const;
export type AwardSource = (typeof awardSources)[number];
/** Programmes keep their own names in every language. */
export const programmeNames: Record<
  Exclude<AwardSource, 'cardano-treasury'>,
  string
> = {
  'intersect-grants': 'Intersect',
  alphagrowth: 'AlphaGrowth',
  'cardano-builder-dao': 'Cardano Builder DAO',
  amaru: 'Amaru',
  'project-catalyst': 'Project Catalyst',
};

const day = z.string().refine((value) => instant(value) !== null);
const count = z.number().int().nonnegative();
const web = z.string().regex(/^https:\/\/[^\s]+$/);
const amount = z.object({
  currency: z.string().min(1),
  value: z.string().regex(/^\d+(?:\.\d+)?$/),
});
const meaning = z.enum(['withdrawn', 'awarded', 'paid', 'received']);
const source = z.enum(awardSources);

const award = z.object({
  source,
  id: z.string().min(1),
  round: z.object({ label: z.string() }).nullable(),
  title: z.string().nullable(),
  record: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('governance-action'), id: z.string().min(1) }),
    z.object({ kind: z.literal('proposal'), id: z.string().min(1) }),
    z.object({ kind: z.literal('catalyst-proposal'), url: web }),
  ]),
  status: z.enum([
    'enacted',
    'paid',
    'complete',
    'in-progress',
    'closed',
    'awarded',
    'unknown',
    'completed',
    'open',
    'did-not-finish',
    'not-started',
  ]),
  date: day.nullable(),
  amount: z.discriminatedUnion('availability', [
    amount.extend({ availability: z.literal('published'), meaning }),
    z.object({ availability: z.literal('not published'), meaning }),
  ]),
  awarded: amount.optional(),
  reached: z.array(amount).optional(),
  shared: z.boolean().nullable(),
});
export type WorkAward = z.infer<typeof award>;

const link = z.enum(['suggested', 'confirmed']);
const linkedAward = z.object({
  link,
  organisation: z.string().nullable(),
  source,
  award: award.nullable(),
});
export type LinkedAward = z.infer<typeof linkedAward>;
/** Treasury actions it is linked to that are no awards. Absent from an API older than #956. */
const requests = z
  .array(
    z.object({
      link,
      organisation: z.string().nullable(),
      action: z.string().min(1),
    }),
  )
  .optional();

export const weeksInYear = 52;
const weekly = z.array(count).length(weeksInYear);
const repository = z.object({
  name: z.string().min(1),
  url: web,
  description: z.string().nullable(),
  language: z.string().nullable(),
  shared: z.boolean(),
  missingSince: day.nullable(),
  activity: z
    .object({
      lastCommitAt: day.nullable(),
      firstWeek: z.iso.date(),
      weeklyCommits: weekly,
      weeklyVersions: weekly,
      commits: count,
      // Absent from an API older than #955, and null until the next reading.
      contributors: count.nullish(),
      forks: count.nullish(),
    })
    .nullable(),
  /** Who uses its packages. Absent from an API older than #955, null when not read yet. */
  usedBy: z
    .object({
      figuresFrom: day.nullable(),
      packages: count,
      projects: count,
      complete: z.boolean(),
      top: z.array(z.object({ name: z.string().min(1), url: web })),
    })
    .nullish(),
  awards: z.array(linkedAward),
  requests,
});
export type WorkRepository = z.infer<typeof repository>;

const figures = z
  .object({ transactions: count, rank: z.number().int().positive() })
  .nullable();
const app = z.object({
  label: z.string().min(1),
  shared: z.boolean(),
  status: z.enum(['tracked', 'not_tracked', 'not_read']),
  name: z.string().nullable(),
  last30Days: figures,
  last365Days: figures,
  trend: z.array(z.object({ on: day, transactions: count.nullable() })),
  awards: z.array(linkedAward),
  requests,
});
export type WorkApp = z.infer<typeof app>;

const read = {
  availability: z.literal('read'),
  readAt: day,
  outOfDate: z.boolean(),
};
const notRead = { availability: z.literal('not read') };
const fundingSource = z.discriminatedUnion('availability', [
  z.object({
    ...read,
    source,
    awards: count,
    totals: z.array(amount.extend({ meaning })),
    notPublished: count,
    shared: count,
  }),
  z.object({ availability: z.literal('unavailable'), source }),
]);
export type FundingSource = z.infer<typeof fundingSource>;
const leaderboard = z.discriminatedUnion('availability', [
  z.object({ ...read, source: z.string().min(1), generatedOn: day }),
  z.object(notRead),
]);

export const entityBodyOfWorkSchema = z.object({
  groups: z.array(z.object({ slug: z.string(), name: z.string() })),
  repositories: z.array(repository),
  awardsWithoutWork: z.array(award),
  apps: z.array(app),
  commits: z
    .object({ firstWeek: z.iso.date(), total: count, repositories: count })
    .nullable(),
  sources: z.object({
    funding: z.array(fundingSource),
    github: z
      .discriminatedUnion('availability', [
        z.object({ ...read, repositoriesNotRead: count }),
        z.object({ ...notRead, repositoriesNotRead: count }),
      ])
      .nullable(),
    usedBy: z
      .discriminatedUnion('availability', [
        z.object({
          ...read,
          figuresFrom: day.nullable(),
          repositoriesNotRead: count,
        }),
        z.object({ ...notRead, repositoriesNotRead: count }),
      ])
      .nullish(),
    leaderboard: z
      .object({ last30Days: leaderboard, last365Days: leaderboard })
      .nullable(),
  }),
});
export type EntityBodyOfWork = z.infer<typeof entityBodyOfWorkSchema>;

/** What the details need of `GET /entities/:slug/awards`. */
export const entityAwardsSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('awards'),
    awards: z.array(award),
    sources: z.array(
      z.object({ source, availability: z.enum(['read', 'unavailable']) }),
    ),
  }),
  z.object({ kind: z.literal('on group page'), groups: z.array(z.string()) }),
]);

/** `linked`: funded work. `unlinked`: an award without work. `unfunded`: work without an award. */
export type WorkRow = {
  key: string;
  kind: WorkKind;
  /** Absent on an award without work. */
  repository?: WorkRepository;
  awards: LinkedAward[];
};
export const workKinds = ['linked', 'unlinked', 'unfunded'] as const;
export type WorkKind = (typeof workKinds)[number];
export const workOrders = ['funded', 'commits', 'latest'] as const;
export type WorkOrder = (typeof workOrders)[number];

export function workRows(work: EntityBodyOfWork): WorkRow[] {
  return [
    ...work.repositories.map((repository): WorkRow => ({
      key: `repository ${repository.name}`,
      kind: repository.awards.length ? 'linked' : 'unfunded',
      repository,
      awards: repository.awards,
    })),
    ...work.awardsWithoutWork.map((award): WorkRow => ({
      key: `award ${award.source} ${award.id}`,
      kind: 'unlinked',
      awards: [
        {
          link: 'confirmed',
          organisation: null,
          source: award.source,
          award,
        },
      ],
    })),
  ];
}

type AwardName = Pick<WorkAward, 'source' | 'id'>;
const awardKey = ({ source, id }: AwardName) =>
  `${source} ${source === 'cardano-treasury' ? (canonicalGovernanceActionId(id) ?? id) : id}`;
export const sameAward = (a: AwardName, b: AwardName) =>
  awardKey(a) === awardKey(b);
export type AwardWork = {
  /** The repository's name or the app's label. Two apps can share a name. */
  id: string;
  name: string;
  app: boolean;
  link: LinkedAward['link'];
};
/**
 * All the work each award, or treasury action that is no award, is linked to by name. A link to
 * a whole organisation names no single work.
 */
export function workByAward(work: EntityBodyOfWork) {
  const found = new Map<string, AwardWork[]>();
  const add = (
    { awards, requests = [] }: Pick<WorkRepository, 'awards' | 'requests'>,
    item: Omit<AwardWork, 'link'>,
  ) => {
    const named = [
      ...awards,
      ...requests.map(({ action, ...request }) => ({
        ...request,
        award: { source: 'cardano-treasury' as const, id: action },
      })),
    ];
    for (const { award, organisation, link } of named) {
      if (!award || organisation) continue;
      const key = awardKey(award);
      found.set(key, [...(found.get(key) ?? []), { ...item, link }]);
    }
  };
  for (const repository of work.repositories)
    add(repository, { id: repository.name, name: repository.name, app: false });
  for (const app of work.apps)
    add(app, { id: app.label, name: app.name ?? app.label, app: true });
  return (award: AwardName) => found.get(awardKey(award)) ?? [];
}

export const fromSource = (rows: readonly WorkRow[], source?: AwardSource) =>
  rows.filter(
    ({ awards }) => !source || awards.some((award) => award.source === source),
  );

const commitsOf = ({ repository }: WorkRow) =>
  repository ? (repository.activity?.commits ?? -1) : -2;
const latestOf = ({ repository }: WorkRow) =>
  instant(repository?.activity?.lastCommitAt ?? null)?.getTime() ?? -Infinity;

/** Rows that tie keep the order of the API. An award without work has no commits to compare. */
export function orderRows(rows: readonly WorkRow[], order: WorkOrder) {
  const byCommits = (a: WorkRow, b: WorkRow) => commitsOf(b) - commitsOf(a);
  return rows.toSorted((a, b) => {
    if (order === 'commits') return byCommits(a, b);
    if (order === 'latest') {
      const [first, second] = [latestOf(a), latestOf(b)];
      if (first === second) return byCommits(a, b);
      return second > first ? 1 : -1;
    }
    return (
      workKinds.indexOf(a.kind) - workKinds.indexOf(b.kind) || byCommits(a, b)
    );
  });
}

const weekMs = 7 * 24 * 60 * 60 * 1000;
export const weekStart = (firstWeek: string, week: number) =>
  new Date(Date.parse(firstWeek) + week * weekMs).toISOString().slice(0, 10);

/** The first week of the table: the newest year that any repository was read for. */
export const tableFirstWeek = (repositories: readonly WorkRepository[]) =>
  repositories
    .flatMap(({ activity }) => activity?.firstWeek ?? [])
    .sort()
    .at(-1);

export type WeekReading = { commits: number; versions: number };
/** A repository's weeks under the table's. Null where it was not read again yet, which is not "no commits". */
export function repositoryWeeks(
  { activity }: WorkRepository,
  firstWeek: string,
): (WeekReading | null)[] {
  if (!activity) return Array(weeksInYear).fill(null);
  const behind = Math.round(
    (Date.parse(firstWeek) - Date.parse(activity.firstWeek)) / weekMs,
  );
  return Array.from({ length: weeksInYear }, (_, week) => {
    const commits = activity.weeklyCommits[week + behind];
    return commits === undefined
      ? null
      : { commits, versions: activity.weeklyVersions[week + behind] };
  });
}

/**
 * Everything the entity's own repositories did in each week. Shared ones are not its work alone.
 * Null where none of them was read for that week yet, which is not "no commits".
 */
export function ownWeeks(
  repositories: readonly WorkRepository[],
  firstWeek: string,
) {
  const own = repositories
    .filter(({ shared }) => !shared)
    .map((repository) => repositoryWeeks(repository, firstWeek));
  return Array.from({ length: weeksInYear }, (_, week) => {
    const readings = own.flatMap((weeks) => weeks[week] ?? []);
    if (own.length && !readings.length) return null;
    return {
      commits: readings.reduce((sum, { commits }) => sum + commits, 0),
      versions: readings.reduce((sum, { versions }) => sum + versions, 0),
      repositories: readings.filter(({ commits }) => commits > 0).length,
    };
  });
}

/** Nothing at all, and every source could be read: only then is it safe to say so. */
export const nothingOnRecord = (work: EntityBodyOfWork) =>
  !work.groups.length &&
  !work.repositories.length &&
  !work.awardsWithoutWork.length &&
  !work.apps.length &&
  !work.sources.funding.length &&
  !work.sources.github;
