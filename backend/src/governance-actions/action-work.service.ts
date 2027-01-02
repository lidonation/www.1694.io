import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { entityNetwork } from 'src/entity-registry/entity-network';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import { workSince } from 'src/governance-core/treasury/action-work';
import { canonicalActionId } from 'src/proposals/proposal-votes.service';
import { DataSource } from 'typeorm';
import { epochPoint, findAction } from './action-facts';
import type {
  ActionWork,
  ActionWorkRepository,
  FinishedWork,
  OpenIssue,
} from './action-work.contract';
import {
  ACTION_PROGRESS_PAGES_SQL,
  ACTION_WORK_REPOSITORIES_SQL,
  FINISHED_WORK_SQL,
  OPEN_ISSUES_SQL,
} from './action-work.sql';

type Reading = {
  id: string;
  readAt: Date;
  firstDay: string;
  dailyCommits: number[];
};
type RepositoryRow = Pick<
  ActionWorkRepository,
  'name' | 'url' | 'link' | 'shared'
> & { missingSince: Date | null } & (
    Reading | { [key in keyof Reading]: null }
  );
type FinishedRow = Omit<FinishedWork, 'on'> & {
  kind: 'issue' | 'pull_request' | 'release';
  on: Date;
};
type OpenRow = Omit<OpenIssue, 'updatedAt'> & {
  updatedAt: Date;
  total: number;
};

const DAY_MS = 86_400_000;
/** The daily job, after two runs that did not happen or failed. */
const MAX_AGE_MS = 3 * DAY_MS;
const OPEN_ISSUES_SHOWN = 6;

const dayOf = (at: string | Date) =>
  Math.floor(new Date(at).getTime() / DAY_MS);
const isoDay = (day: number) =>
  new Date(day * DAY_MS).toISOString().slice(0, 10);
/** Day 0 was a Thursday. */
const mondayOf = (day: number) => day - ((day + 3) % 7);

/** The public work in the code linked to an enacted treasury withdrawal (#980). */
@Injectable()
export class ActionWorkService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly governance: GovernanceService,
    private readonly gateway: GatewayActions,
  ) {}

  async read(input: string): Promise<ActionWork> {
    const { ref, action } = await findAction(
      input,
      this.governance,
      this.gateway,
    );
    if (action.type !== 'treasury-withdrawal' || action.status !== 'enacted')
      throw new NotFoundException('No treasury withdrawal was enacted here');
    const enactedAt = epochPoint(action, action.enacted_epoch)?.date;
    if (!enactedAt)
      throw new ServiceUnavailableException(
        'The date of enactment cannot be read',
      );
    const now = new Date();
    const since = workSince(new Date(enactedAt), now);
    const network = entityNetwork(this.config);
    const [rows, progressPages] = await Promise.all([
      this.db.query<RepositoryRow[]>(ACTION_WORK_REPOSITORIES_SQL, [
        network,
        ref,
        since,
      ]),
      this.db.query<ActionWork['progressPages']>(ACTION_PROGRESS_PAGES_SQL, [
        network,
        ref,
      ]),
    ]);
    const readings = rows.filter(
      (row): row is RepositoryRow & Reading => row.readAt !== null,
    );
    return {
      id: canonicalActionId(ref),
      enactedAt,
      since,
      shortened: since > enactedAt.slice(0, 10),
      repositories: rows.map(
        ({ name, url, link, shared, missingSince, readAt }) => ({
          name,
          url,
          link,
          shared,
          missingSince: missingSince?.toISOString() ?? null,
          read: readAt && {
            at: readAt.toISOString(),
            outOfDate:
              !missingSince && now.getTime() - readAt.getTime() > MAX_AGE_MS,
          },
        }),
      ),
      progressPages,
      work: readings.length ? await this.workIn(readings, since) : null,
    };
  }

  private async workIn(
    readings: Reading[],
    since: string,
  ): Promise<ActionWork['work']> {
    const ids = readings.map(({ id }) => id);
    const [finished, open] = await Promise.all([
      this.db.query<FinishedRow[]>(FINISHED_WORK_SQL, [ids, since]),
      this.db.query<OpenRow[]>(OPEN_ISSUES_SQL, [ids, OPEN_ISSUES_SHOWN]),
    ]);
    const ofKind = (wanted: FinishedRow['kind']): FinishedWork[] =>
      finished.flatMap(({ kind, on, ...row }) =>
        kind === wanted ? [{ ...row, on: on.toISOString() }] : [],
      );
    const issues = ofKind('issue');
    const pullRequests = ofKind('pull_request');
    const releases = ofKind('release');
    const { firstWeek, weeklyCommits } = commitsByWeek(readings, since);
    return {
      firstWeek,
      weeklyCommits,
      totals: {
        commits: weeklyCommits.reduce((total, n) => total + n, 0),
        pullRequestsMerged: pullRequests.length,
        issuesClosed: issues.length,
        issuesOpen: open[0]?.total ?? 0,
        releases: releases.length,
      },
      finished: { issues, pullRequests, releases },
      open: open.map(({ repository, number, title, url, updatedAt }) => ({
        repository,
        number,
        title,
        url,
        updatedAt: updatedAt.toISOString(),
      })),
    };
  }
}

/** Weeks start on Monday, 00:00 UTC, and end with the latest reading. */
function commitsByWeek(readings: Reading[], since: string) {
  const start = dayOf(since);
  const first = mondayOf(start);
  const last = Math.max(start, ...readings.map(({ readAt }) => dayOf(readAt)));
  const weeklyCommits = Array<number>(Math.floor((last - first) / 7) + 1).fill(
    0,
  );
  for (const { firstDay, dailyCommits } of readings)
    dailyCommits.forEach((commits, i) => {
      const day = dayOf(firstDay) + i;
      if (day >= start && day <= last)
        weeklyCommits[Math.floor((day - first) / 7)] += commits;
    });
  return { firstWeek: isoDay(first), weeklyCommits };
}
