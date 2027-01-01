import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { readEntityApps, type EntityApps } from './entity-apps';
import type { AwardSource } from './entity-awards.contract';
import {
  EntityAwardsService,
  findEntity,
  type AwardName,
} from './entity-awards.service';
import type {
  EntityBodyOfWork,
  FundingSource,
  LeaderboardSource,
  LinkedAward,
  WorkRepository,
} from './entity-body-of-work.contract';
import {
  HAS_CODE_SQL,
  WORK_LINKS_SQL,
  WORK_REPOSITORIES_SQL,
} from './entity-body-of-work.sql';
import { entityNetwork } from './entity-network';
import type { EntityRedirect } from './entity-profile.contract';

type RepositoryRow = {
  name: string;
  url: string;
  description: string | null;
  language: string | null;
  /** The work items that bring it: itself, its organisation, or both. */
  refs: string[];
  shared: boolean;
  missingSince: Date | null;
  readAt: Date | null;
  checkedAt: Date | null;
  defaultBranch: string | null;
  lastCommitAt: Date | null;
  firstWeek: string | null;
  weeklyCommits: number[] | null;
  weeklyVersions: number[] | null;
};
type LinkRow = AwardName & {
  kind: 'github_organisation' | 'github_repository' | 'leaderboard_app';
  ref: string;
  status: LinkedAward['link'];
};
type Awards = Omit<
  Awaited<ReturnType<EntityAwardsService['awardsOf']>>,
  'nameOf'
>;

const DAY_MS = 24 * 60 * 60 * 1000;
/** The daily jobs, after two runs that did not happen or failed. */
const JOB_MAX_AGE_MS = 3 * DAY_MS;
/** Rounds are saved copies that people renew, as on the profile. Treasury awards are read live. */
const ROUND_MAX_AGE_MS = 30 * DAY_MS;
const FUNDING_MAX_AGE_MS: Record<AwardSource, number> = {
  'cardano-treasury': DAY_MS,
  'intersect-grants': ROUND_MAX_AGE_MS,
  alphagrowth: ROUND_MAX_AGE_MS,
  'cardano-builder-dao': ROUND_MAX_AGE_MS,
  amaru: ROUND_MAX_AGE_MS,
  'project-catalyst': JOB_MAX_AGE_MS,
};
const isOutOfDate = (readAt: string | Date, maxAge: number) =>
  Date.now() - new Date(readAt).getTime() > maxAge;

const noAwards: Awards = { awards: [], sources: [], named: () => null };
const sum = (numbers: readonly number[]) =>
  numbers.reduce((total, n) => total + n, 0);

/** An entity's code and apps, and the awards behind them (#890). */
@Injectable()
export class EntityBodyOfWorkService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly entityAwards: EntityAwardsService,
  ) {}

  async read(slug: string): Promise<EntityBodyOfWork | EntityRedirect> {
    const entity = await findEntity(this.db, slug);
    if (entity.slug !== slug) return { slug: entity.slug, redirected: true };
    const [rows, links, [{ hasCode }], apps, funded] = await Promise.all([
      this.db.query<RepositoryRow[]>(WORK_REPOSITORIES_SQL, [entity.id]),
      this.db.query<LinkRow[]>(WORK_LINKS_SQL, [
        entity.id,
        entityNetwork(this.config),
      ]),
      this.db.query<[{ hasCode: boolean }]>(HAS_CODE_SQL, [entity.id]),
      readEntityApps(this.db, entity.id),
      entity.groups.length ? noAwards : this.entityAwards.awardsOf(entity),
    ]);
    const awardsOf = linkedAwards(links, funded);
    const repositories = rows
      .map((row) => repository(row, awardsOf))
      .sort(byFundedThenCommits);
    const workApps = apps.apps.map((app) => ({
      ...app,
      awards: awardsOf('leaderboard_app', [app.label]),
    }));
    const linked = new Set(
      [...repositories, ...workApps].flatMap(({ awards }) =>
        awards.map(({ award }) => award),
      ),
    );
    return {
      groups: entity.groups,
      repositories,
      awardsWithoutWork: funded.awards.filter((award) => !linked.has(award)),
      apps: workApps,
      commits: ownCommits(repositories),
      sources: {
        funding: funded.sources.map((source): FundingSource =>
          source.availability === 'read'
            ? {
                ...source,
                outOfDate: isOutOfDate(
                  source.readAt,
                  FUNDING_MAX_AGE_MS[source.source],
                ),
              }
            : source,
        ),
        github: hasCode ? githubSource(rows) : null,
        leaderboard: workApps.length
          ? {
              last30Days: leaderboardSource(apps.last30Days),
              last365Days: leaderboardSource(apps.last365Days),
            }
          : null,
      },
    };
  }
}

/**
 * Finds the awards linked to a piece of work, in the order of the awards. An award that is
 * linked twice, by itself and with its organisation, counts once: a confirmed link wins,
 * then the one to the work itself. A link to something that was never funded is left out.
 */
function linkedAwards(links: LinkRow[], { awards, sources, named }: Awards) {
  const position = new Map(
    awards.map(({ source, id }, i) => [`${source} ${id}`, i]),
  );
  const unavailable = new Set(
    sources.flatMap(({ source, availability }) =>
      availability === 'unavailable' ? [source] : [],
    ),
  );
  const resolved = links.flatMap(({ kind, ref, status, ...link }) => {
    const name = named(link);
    if (!name) return [];
    const key = `${name.source} ${name.id}`;
    const at = position.get(key) ?? awards.length;
    if (at === awards.length && !unavailable.has(name.source)) return [];
    const award: LinkedAward = {
      link: status,
      organisation: kind === 'github_organisation' ? ref : null,
      source: name.source,
      award: awards[at] ?? null,
    };
    return [{ kind, ref, key, at, award }];
  });
  const strength = ({ link, organisation }: LinkedAward) =>
    (link === 'confirmed' ? 2 : 0) + (organisation ? 0 : 1);

  return (kind: 'code' | 'leaderboard_app', refs: string[]): LinkedAward[] => {
    const best = new Map<string, (typeof resolved)[number]>();
    for (const link of resolved) {
      if ((link.kind === 'leaderboard_app') !== (kind === 'leaderboard_app'))
        continue;
      if (!refs.includes(link.ref)) continue;
      const other = best.get(link.key);
      if (!other || strength(link.award) > strength(other.award))
        best.set(link.key, link);
    }
    return [...best.values()]
      .sort((a, b) => a.at - b.at)
      .map(({ award }) => award);
  };
}

function repository(
  row: RepositoryRow,
  awardsOf: ReturnType<typeof linkedAwards>,
): WorkRepository {
  return {
    name: row.name,
    url: row.url,
    description: row.description,
    language: row.language,
    shared: row.shared,
    missingSince: row.missingSince?.toISOString() ?? null,
    activity: row.readAt
      ? {
          readAt: row.readAt.toISOString(),
          defaultBranch: row.defaultBranch,
          lastCommitAt: row.lastCommitAt?.toISOString() ?? null,
          firstWeek: row.firstWeek,
          weeklyCommits: row.weeklyCommits,
          weeklyVersions: row.weeklyVersions,
          commits: sum(row.weeklyCommits),
        }
      : null,
    awards: awardsOf('code', row.refs),
  };
}

const byFundedThenCommits = (a: WorkRepository, b: WorkRepository) =>
  Number(b.awards.length > 0) - Number(a.awards.length > 0) ||
  (b.activity?.commits ?? -1) - (a.activity?.commits ?? -1) ||
  a.name.localeCompare(b.name);

/** One repository can be read later than another, so only the weeks of the latest year count. */
function ownCommits(
  repositories: readonly WorkRepository[],
): EntityBodyOfWork['commits'] {
  const own = repositories.flatMap(({ shared, activity }) =>
    activity && !shared ? [activity] : [],
  );
  if (!own.length) return null;
  const firstWeek = own
    .map((activity) => activity.firstWeek)
    .sort()
    .at(-1);
  const weeksBefore = (week: string) =>
    (Date.parse(firstWeek) - Date.parse(week)) / (7 * DAY_MS);
  return {
    firstWeek,
    total: sum(
      own.map((activity) =>
        sum(activity.weeklyCommits.slice(weeksBefore(activity.firstWeek))),
      ),
    ),
    repositories: own.length,
  };
}

/** A repository that is gone has no newer reading, so what counts is when we last looked. */
function githubSource(
  rows: readonly RepositoryRow[],
): EntityBodyOfWork['sources']['github'] {
  const dates = rows.flatMap(({ missingSince, checkedAt, readAt }) =>
    readAt ? [missingSince ? checkedAt : readAt] : [],
  );
  const repositoriesNotRead = rows.length - dates.length;
  if (!dates.length) return { availability: 'not read', repositoriesNotRead };
  const oldest = new Date(Math.min(...dates.map((date) => date.getTime())));
  return {
    availability: 'read',
    readAt: oldest.toISOString(),
    outOfDate: isOutOfDate(oldest, JOB_MAX_AGE_MS),
    repositoriesNotRead,
  };
}

const leaderboardSource = (
  read: EntityApps['last30Days'],
): LeaderboardSource =>
  read
    ? {
        availability: 'read',
        source: read.source,
        generatedOn: read.generatedOn,
        readAt: read.readAt.toISOString(),
        outOfDate: isOutOfDate(read.readAt, JOB_MAX_AGE_MS),
      }
    : { availability: 'not read' };
