import { z } from 'zod';
import { outboundFetch } from '../common/http/shared/http-client';
import { type Weeks, weekOf } from './weeks';

const API = 'https://api.github.com/graphql';
/** GitHub's largest page. */
const PAGE = 100;
/** Repositories asked for by name or ID in one request. */
const BATCH = 50;
/** 50,000 commits or tags in a year, or 20,000 repositories of one owner. */
const MAX_PAGES = 500;
const RATE_LIMIT = /rate limit/i;
/** Bots that commit from an ordinary account, by GitHub's number for it: renovate-bot. */
const BOT_ACCOUNTS = new Set([25180681]);

/** Nothing more can be read in this run. The next one goes on from here. */
export class GitHubLimitReached extends Error {}
/** The token is wrong, expired or blocked. A person has to replace it. */
export class GitHubTokenRefused extends Error {}

const time = z.iso.datetime({ offset: true });
const pageInfo = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});
const repositoryRow = z.object({
  id: z.string().min(1),
  nameWithOwner: z.string().regex(/^[^/\s]+\/[^/\s]+$/),
  url: z.url().startsWith('https://github.com/'),
  isFork: z.boolean(),
  isPrivate: z.boolean(),
});
const REPOSITORY = 'id nameWithOwner url isFork isPrivate';

const ownerPage = z.object({
  repositoryOwner: z
    .object({
      repositories: z.object({ pageInfo, nodes: z.array(repositoryRow) }),
    })
    .nullable(),
});
const commitPage = z.object({
  pageInfo,
  nodes: z.array(
    z.object({
      committedDate: time,
      author: z
        .object({
          user: z
            .object({ id: z.string(), databaseId: z.number().nullable() })
            .nullable(),
        })
        .nullable(),
    }),
  ),
});
const tagPage = z.object({
  pageInfo,
  nodes: z.array(
    z.object({
      name: z.string(),
      target: z
        .object({
          committedDate: time.optional(),
          tagger: z.object({ date: time.nullable() }).nullish(),
        })
        .nullable(),
    }),
  ),
});
const activityPage = z.object({
  node: z
    .object({
      description: z.string().nullable(),
      forkCount: z.int().nonnegative(),
      primaryLanguage: z.object({ name: z.string() }).nullable(),
      defaultBranchRef: z
        .object({
          name: z.string(),
          target: z.object({
            committedDate: time,
            history: commitPage.optional(),
          }),
        })
        .nullable(),
      refs: tagPage.nullish(),
    })
    .nullable(),
});
const answer = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z
    .array(
      z.object({
        type: z.string().optional(),
        message: z.string(),
        path: z.array(z.union([z.string(), z.number()])).optional(),
      }),
    )
    .optional(),
});
type Answer = z.infer<typeof answer>;

export type Repository = {
  id: string;
  name: string;
  url: string;
  fork: boolean;
};
export type RepositoryActivity = {
  description: string | null;
  language: string | null;
  defaultBranch: string | null;
  lastCommitAt: string | null;
  /** Different GitHub accounts that committed in these weeks, without bots. */
  contributors: number;
  forks: number;
  weeklyCommits: number[];
  weeklyVersions: number[];
};

/** A tag such as `v2`, `1.4.0` or `core@1.9.0`, and not `nightly` or `latest`. */
export const isVersion = (tag: string) =>
  /\d+\.\d+|(?:^|[^a-z0-9])v\d+/i.test(tag);

const toRepository = (row: z.infer<typeof repositoryRow>): Repository => ({
  id: row.id,
  name: row.nameWithOwner,
  url: row.url,
  fork: row.isFork,
});

/**
 * Public repositories on GitHub. The names and emails of commit authors are never asked for,
 * and the IDs of their accounts never leave this class.
 */
export class GitHubSource {
  constructor(private readonly token: string) {
    // fetch() repeats a header it cannot send in its error, token included.
    if (!/^\w+$/.test(token))
      throw new GitHubTokenRefused('it is not in the form of a GitHub token');
  }

  /** Every public repository of an organisation or a user, forks included. Null when there is none. */
  async ownedBy(owner: string): Promise<Repository[] | null> {
    const found = new Map<string, Repository>();
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const { repositoryOwner } = await this.askAll(
        ownerPage,
        `query($owner: String!, $after: String) {
          repositoryOwner(login: $owner) {
            repositories(first: ${PAGE}, after: $after, privacy: PUBLIC, ownerAffiliations: OWNER) {
              pageInfo { hasNextPage endCursor }
              nodes { ${REPOSITORY} }
            }
          }
        }`,
        { owner, after },
      );
      if (!repositoryOwner) return null;
      const { nodes, pageInfo } = repositoryOwner.repositories;
      for (const row of nodes)
        if (!row.isPrivate) found.set(row.id, toRepository(row));
      if (!pageInfo.hasNextPage) return [...found.values()];
      after = pageInfo.endCursor;
    }
    throw new Error('it has too many repositories');
  }

  /**
   * Repositories by `owner/name`; GitHub follows a rename. Null is a repository that is
   * missing or private. One that could not be read is not in the answer.
   */
  byName(names: string[]): Promise<Map<string, Repository | null>> {
    return this.lookUp(names, (name) => {
      const [owner, repository] = name.split('/');
      return `repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repository)}) { ${REPOSITORY} }`;
    });
  }

  /** The same by GitHub's ID, which finds a repository wherever it has moved. */
  byId(ids: string[]): Promise<Map<string, Repository | null>> {
    return this.lookUp(
      ids,
      (id) =>
        `node(id: ${JSON.stringify(id)}) { ... on Repository { ${REPOSITORY} } }`,
    );
  }

  /**
   * One repository's activity, or null when it is gone. Commit dates are read one by one:
   * GitHub's own count between two dates leaves out commits that are not in date order.
   */
  async activity(id: string, weeks: Weeks): Promise<RepositoryActivity | null> {
    const weeklyCommits = Array<number>(weeks.count).fill(0);
    const weeklyVersions = Array<number>(weeks.count).fill(0);
    const people = new Set<string>();
    const count = (into: number[], at: string | null | undefined) => {
      const week = at ? weekOf(at, weeks) : undefined;
      if (week !== undefined) into[week]++;
      return week !== undefined;
    };
    let read: Omit<
      RepositoryActivity,
      'contributors' | 'weeklyCommits' | 'weeklyVersions'
    >;
    let commits: string | null | undefined = null;
    let tags: string | null | undefined = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const { node } = await this.askAll(
        activityPage,
        `query($id: ID!, $since: GitTimestamp!, $commits: String, $tags: String, $readCommits: Boolean!, $readTags: Boolean!) {
          node(id: $id) {
            ... on Repository {
              description
              forkCount
              primaryLanguage { name }
              defaultBranchRef {
                name
                target {
                  ... on Commit {
                    committedDate
                    history(first: ${PAGE}, after: $commits, since: $since) @include(if: $readCommits) {
                      pageInfo { hasNextPage endCursor }
                      nodes { committedDate author { user { id databaseId } } }
                    }
                  }
                }
              }
              refs(refPrefix: "refs/tags/", first: ${PAGE}, after: $tags, orderBy: { field: TAG_COMMIT_DATE, direction: DESC }) @include(if: $readTags) {
                pageInfo { hasNextPage endCursor }
                nodes {
                  name
                  target { ... on Commit { committedDate } ... on Tag { tagger { date } } }
                }
              }
            }
          }
        }`,
        {
          id,
          since: weeks.first.toISOString(),
          commits,
          tags,
          readCommits: commits !== undefined,
          readTags: tags !== undefined,
        },
      );
      if (!node) return null;
      const branch = node.defaultBranchRef;
      read ??= {
        description: node.description,
        forks: node.forkCount,
        language: node.primaryLanguage?.name ?? null,
        defaultBranch: branch?.name ?? null,
        lastCommitAt: branch?.target.committedDate ?? null,
      };

      const history = branch?.target.history;
      for (const { committedDate, author } of history?.nodes ?? []) {
        const account = author?.user;
        if (
          count(weeklyCommits, committedDate) &&
          account &&
          !account.id.startsWith('BOT_') &&
          !BOT_ACCOUNTS.has(account.databaseId)
        )
          people.add(account.id);
      }
      commits = history?.pageInfo.hasNextPage
        ? history.pageInfo.endCursor
        : undefined;

      const taggedAt = (node.refs?.nodes ?? []).map(({ name, target }) => ({
        name,
        at: target?.tagger?.date ?? target?.committedDate,
      }));
      for (const { name, at } of taggedAt)
        if (isVersion(name)) count(weeklyVersions, at);
      // Newest first, so a page that ends before the first week is the last one needed.
      const oldest = taggedAt.at(-1)?.at;
      tags =
        node.refs?.pageInfo.hasNextPage &&
        !(oldest && new Date(oldest) < weeks.first)
          ? node.refs.pageInfo.endCursor
          : undefined;

      if (commits === undefined && tags === undefined)
        return {
          ...read,
          contributors: people.size,
          weeklyCommits,
          weeklyVersions,
        };
    }
    throw new Error('it has too many commits or tags');
  }

  private async lookUp(
    keys: string[],
    field: (key: string) => string,
  ): Promise<Map<string, Repository | null>> {
    const found = new Map<string, Repository | null>();
    for (let from = 0; from < keys.length; from += BATCH) {
      const batch = keys.slice(from, from + BATCH);
      const { data, errors = [] } = await this.ask(
        `{ ${batch.map((key, i) => `r${i}: ${field(key)}`).join('\n')} }`,
        {},
      );
      batch.forEach((key, i) => {
        const row = data?.[`r${i}`];
        const parsed = repositoryRow.safeParse(row);
        if (parsed.success)
          found.set(
            key,
            parsed.data.isPrivate ? null : toRepository(parsed.data),
          );
        else if (
          row === null &&
          errors.some(
            ({ type, path }) => type === 'NOT_FOUND' && path?.[0] === `r${i}`,
          )
        )
          found.set(key, null);
      });
    }
    return found;
  }

  /** An answer without errors, save that what was asked for does not exist. */
  private async askAll<T>(
    schema: z.ZodType<T>,
    query: string,
    variables: object,
  ): Promise<T> {
    const { data, errors = [] } = await this.ask(query, variables);
    const error = errors.find(
      ({ type, path }) => !(type === 'NOT_FOUND' && path?.length === 1),
    );
    if (error)
      throw new Error(`GitHub answered ${error.type ?? error.message}`);
    return schema.parse(data);
  }

  private async ask(query: string, variables: object): Promise<Answer> {
    const response = await outboundFetch(API, {
      upstream: 'github',
      cache: { bypass: true },
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
      headers: {
        authorization: `Bearer ${this.token}`,
        'content-type': 'application/json',
        'user-agent': '1694.io',
        // Older repositories still have an ID in GitHub's previous form otherwise.
        'x-github-next-global-id': '1',
      },
      body: JSON.stringify({ query, variables }),
    });
    if (response.ok) {
      const body = answer.parse(await response.json());
      // GitHub uses both RATE_LIMITED and RATE_LIMIT, and only a message for its secondary limit.
      if (
        body.errors?.some(
          ({ type, message }) =>
            type?.startsWith('RATE_LIMIT') || RATE_LIMIT.test(message),
        )
      )
        throw new GitHubLimitReached();
      return body;
    }
    const { status, headers } = response;
    if (status === 401)
      throw new GitHubTokenRefused(`GitHub answered ${status}`);
    if (status === 403 || status === 429) {
      if (
        status === 429 ||
        headers.has('retry-after') ||
        headers.get('x-ratelimit-remaining') === '0' ||
        RATE_LIMIT.test(await response.text())
      )
        throw new GitHubLimitReached();
      throw new GitHubTokenRefused(`GitHub answered ${status}`);
    }
    throw new Error(`GitHub answered ${status}`);
  }
}
