import { z } from 'zod';
import { outboundFetch } from '../common/http/shared/http-client';
import {
  canBeOwn,
  isSameAddress,
  npmScope,
  ownPackages,
  type Project,
} from './own-packages';

const PACKAGES = 'https://packages.ecosyste.ms/api/v1';
const REPOSITORIES = 'https://repos.ecosyste.ms/api/v1';
/** Their largest page. */
const PAGE = 100;
/** They refuse the default name of an HTTP client, with the same status as for the limit. */
const CLIENT = 'package-usage-reader/1.0';
/** Where they cut off the answer for many repositories, without saying so. */
const MAX_FOUND = 1000;
/** Below the 300 an hour of the free tier, and the job runs once an hour. */
const MAX_REQUESTS = 250;
/** For one repository. Past this its count is not complete. */
const MAX_REQUESTS_EACH = 60;
/** The 500 repositories with the most stars for one package. */
const MAX_PAGES = 5;

/** Nothing more can be read in this run. The next one goes on from here. */
export class SourceLimitReached extends Error {}

const refusal = z.object({ error_msg: z.string() });
const text = z
  .string()
  .nullish()
  .transform((value) => value ?? '');
const found = z.object({
  ecosystem: z.string(),
  name: z.string().min(1),
  status: z.string().nullish(),
  repository_url: text,
});
const packageRow = found
  .extend({
    last_synced_at: z.iso.datetime({ offset: true }),
    dependent_repos_count: z.int().nonnegative().nullish(),
    maintainers: z.array(z.object({ login: text })).nullish(),
    repo_metadata: z.object({ full_name: text }).nullish(),
  })
  .transform((row) => ({
    ecosystem: row.ecosystem,
    name: row.name,
    status: row.status ?? null,
    repositoryUrl: row.repository_url,
    /** The repository the source last had for it, also when the package names none now. */
    lastKnownRepository: row.repo_metadata?.full_name ?? '',
    maintainers: (row.maintainers ?? [])
      .map(({ login }) => login)
      .filter(Boolean),
    /** Null when the source does not say. */
    dependents: row.dependent_repos_count ?? null,
    syncedAt: row.last_synced_at,
  }));
export type Package = z.infer<typeof packageRow>;
const dependentRow = z.object({
  full_name: z.string().min(1),
  html_url: z.url().startsWith('https://'),
  fork: z.boolean().nullish(),
  stargazers_count: z.int().nonnegative().nullish(),
});

export type Dependent = { name: string; url: string; stars: number };
export type Usage = {
  /** How many packages of the project itself were found. */
  packages: number;
  /** The oldest date of the source's copy of them; null without a package. */
  figuresFrom: string | null;
  /** False when there are more packages or users than we read. */
  complete: boolean;
  dependents: Dependent[];
};
export const NO_PACKAGE: Usage = {
  packages: 0,
  figuresFrom: null,
  complete: true,
  dependents: [],
};

/** Packages and who uses them, from ecosyste.ms. One of these for each run: it counts the requests. */
export class EcosystemsSource {
  private requests = 0;

  /**
   * Which of these projects can have a package of their own. One request for all of them,
   * and for each half again when the answer was cut off.
   */
  async withPackages<T extends Project>(projects: T[]): Promise<Set<T>> {
    const rows = await this.ask(
      z.array(found),
      `${PACKAGES}/packages/bulk_lookup`,
      { compact: true, repository_urls: projects.map(({ url }) => url) },
    );
    if (rows.length >= MAX_FOUND && projects.length > 1) {
      const half = Math.ceil(projects.length / 2);
      return new Set([
        ...(await this.withPackages(projects.slice(0, half))),
        ...(await this.withPackages(projects.slice(half))),
      ]);
    }
    return new Set(
      projects.filter((project) =>
        rows.some(
          ({ repository_url, ...row }) =>
            isSameAddress(repository_url, project.url) &&
            canBeOwn({ ...row, status: row.status ?? null }, project),
        ),
      ),
    );
  }

  async usage(project: Project): Promise<Usage> {
    const started = this.requests;
    const { own, more: morePackages } = await this.packagesOf(project);
    if (!own.length) return NO_PACKAGE;
    let complete = !morePackages;
    const dependents = new Map<string, Dependent>();
    // Most used first, so that a limit cuts off the least.
    for (const one of own.toSorted(
      (a, b) => (b.dependents ?? 0) - (a.dependents ?? 0),
    )) {
      if (one.dependents === 0) continue;
      const left = MAX_REQUESTS_EACH - (this.requests - started);
      const pages = Math.min(MAX_PAGES, left);
      const { rows, more } =
        pages > 0
          ? await this.pages(
              dependentRow,
              pages,
              (page) =>
                `${REPOSITORIES}/usage/${one.ecosystem}/${encodeURIComponent(one.name)}/dependent_repositories?file_kind=manifest&fork=false&sort=stargazers_count&order=desc&per_page=${PAGE}&page=${page}`,
            )
          : { rows: [], more: true };
      if (more) complete = false;
      for (const { full_name, html_url, fork, stargazers_count } of rows)
        if (!fork)
          dependents.set(html_url.toLowerCase(), {
            name: full_name,
            url: html_url,
            stars: stargazers_count ?? 0,
          });
    }
    return {
      packages: own.length,
      figuresFrom: own.map(({ syncedAt }) => syncedAt).sort()[0],
      complete,
      dependents: [...dependents.values()],
    };
  }

  /** The project's own packages, with those in its npm scopes that no longer name the repository. */
  private async packagesOf(project: Project) {
    const named = await this.pages(
      packageRow,
      MAX_PAGES,
      (page) =>
        `${PACKAGES}/packages/lookup?repository_url=${encodeURIComponent(project.url)}&per_page=${PAGE}&page=${page}`,
    );
    const own = new Map(
      ownPackages(named.rows, project).map((one) => [
        `${one.ecosystem} ${one.name}`,
        one,
      ]),
    );
    const scopes = new Set(
      [...own.values()].map(npmScope).filter((scope) => scope !== undefined),
    );
    let { more } = named;
    for (const scope of scopes) {
      const { rows, more: moreInScope } = await this.pages(
        packageRow,
        MAX_PAGES,
        (page) =>
          `${PACKAGES}/registries/npmjs.org/namespaces/${encodeURIComponent(scope)}/packages?per_page=${PAGE}&page=${page}`,
      );
      more ||= moreInScope;
      for (const one of rows)
        if (
          !one.repositoryUrl &&
          isSameAddress(one.lastKnownRepository, project.name) &&
          npmScope(one) === scope &&
          canBeOwn(one, project)
        )
          own.set(`${one.ecosystem} ${one.name}`, one);
    }
    return { own: [...own.values()], more };
  }

  /** Up to `most` pages, and whether there were more. */
  private async pages<T>(
    row: z.ZodType<T>,
    most: number,
    address: (page: number) => string,
  ): Promise<{ rows: T[]; more: boolean }> {
    const rows: T[] = [];
    for (let page = 1; page <= most; page++) {
      const read = await this.ask(z.array(row), address(page));
      rows.push(...read);
      if (read.length < PAGE) return { rows, more: false };
    }
    return { rows, more: true };
  }

  private async ask<T>(
    schema: z.ZodType<T>,
    address: string,
    body?: object,
  ): Promise<T> {
    if (this.requests >= MAX_REQUESTS) throw new SourceLimitReached();
    this.requests++;
    const response = await outboundFetch(address, {
      upstream: 'ecosystems',
      cache: { bypass: true },
      signal: AbortSignal.timeout(60_000),
      headers: {
        'user-agent': CLIENT,
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
    });
    if (response.status === 429) {
      const reply = refusal.safeParse(
        await response.json().catch(() => undefined),
      );
      throw new SourceLimitReached(
        reply.success
          ? reply.data.error_msg.slice(0, 200)
          : 'too many requests',
      );
    }
    // They know the package, and no repository that names it.
    if (response.status === 404 && address.startsWith(REPOSITORIES))
      return schema.parse([]);
    if (!response.ok)
      throw new Error(`ecosyste.ms answered ${response.status}`);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success)
      throw new Error('the reply of ecosyste.ms has an unexpected shape');
    return parsed.data;
  }
}
