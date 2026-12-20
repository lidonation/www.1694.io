import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  reviewLanguages,
  type ReviewerCounts,
  type ReviewerMetrics,
} from './translation-volunteers.contract';
import { outboundFetch } from '../common/http/shared/http-client';

const base = new URL('https://translate.2lovelaces.com/api/');
const projectPath = 'projects/1694-io/';
const freshMs = 5 * 60_000;
const staleMs = 60 * 60_000;
const links = z.array(z.string());
const project = z.object({
  slug: z.literal('1694-io'),
  translation_review: z.boolean(),
});
const group = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  defining_project: z.string().nullable(),
  project_selection: z.number(),
  language_selection: z.number(),
  roles: links,
  languages: links,
  projects: links,
  components: links,
});
const role = z.object({ id: z.number().int().positive(), permissions: links });
const user = z.object({
  username: z.string(),
  groups: links,
  is_active: z.boolean(),
  is_superuser: z.boolean(),
});

function apiUrl(path: string) {
  const url = new URL(path, base);
  if (
    url.origin !== base.origin ||
    !url.pathname.startsWith(base.pathname) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new Error('Invalid Weblate API URL');
  return url;
}

const pointsTo = (actual: string, expected: string) =>
  apiUrl(actual).href === apiUrl(expected).href;

export async function fetchReviewerCounts(
  token: string,
  send: typeof fetch = (input, init) =>
    outboundFetch(input as string | URL, { ...init, upstream: 'weblate' }),
): Promise<ReviewerCounts> {
  const signal = AbortSignal.timeout(8_000);
  async function get(path: string): Promise<unknown> {
    const response = await send(apiUrl(path), {
      method: 'GET',
      headers: { Authorization: `Token ${token}`, Accept: 'application/json' },
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new Error('Weblate read failed');
    return response.json();
  }
  async function list<T>(
    path: string,
    schema: z.ZodType<T>,
    identity: (item: T) => string | number,
  ): Promise<T[]> {
    const pageSchema = z.object({
      count: z.number().int().nonnegative(),
      next: z.string().nullable(),
      results: z.array(schema),
    });
    const items: T[] = [];
    const visited = new Set<string>();
    const endpoint = apiUrl(path).pathname;
    let next: string | null = `${path}?page_size=100`;
    let total: number | undefined;
    while (next !== null) {
      const pageUrl = apiUrl(next);
      if (
        pageUrl.pathname !== endpoint ||
        visited.has(pageUrl.href) ||
        visited.size >= 100
      )
        throw new Error('Invalid Weblate pagination');
      visited.add(pageUrl.href);
      const page = pageSchema.parse(await get(pageUrl.href));
      total ??= page.count;
      if (total !== page.count)
        throw new Error('Weblate list changed during refresh');
      items.push(...page.results);
      next = page.next;
    }
    // A moving page boundary can replace an unseen record with a duplicate.
    if (items.length !== total || new Set(items.map(identity)).size !== total)
      throw new Error('Incomplete Weblate list');
    return items;
  }

  const info = project.parse(await get(projectPath));
  const counts: ReviewerCounts = { de: 0, ja: 0, sw: 0, zh: 0, vi: 0 };
  if (!info.translation_review) return counts;
  const [groups, roles, users] = await Promise.all([
    list('groups/', group, (item) => item.id),
    list('roles/', role, (item) => item.id),
    list('users/', user, (item) => item.username),
  ]);
  const canReview = new Map(
    roles.map((entry) => [
      apiUrl(`roles/${entry.id}/`).href,
      entry.permissions.includes('unit.review'),
    ]),
  );
  if (![...canReview.values()].includes(true))
    throw new Error('Weblate review roles unavailable');
  for (const locale of Object.keys(counts) as (keyof ReviewerCounts)[]) {
    const language = reviewLanguages[locale];
    const scoped = groups.filter(
      (entry) =>
        entry.name === language.group &&
        entry.defining_project !== null &&
        pointsTo(entry.defining_project, projectPath),
    );
    const [team] = scoped;
    // These are the explicit approvals managed by reviewers.mjs, not inherited admin privileges.
    if (
      !team ||
      scoped.length !== 1 ||
      team.project_selection !== 0 ||
      team.language_selection !== 0 ||
      team.components.length ||
      team.projects.length !== 1 ||
      !pointsTo(team.projects[0], projectPath) ||
      team.languages.length !== 1 ||
      !pointsTo(team.languages[0], `languages/${language.code}/`)
    )
      throw new Error('Weblate reviewer group scope unavailable');
    const permissions = team.roles.map((ref) =>
      canReview.get(apiUrl(ref).href),
    );
    if (permissions.includes(undefined))
      throw new Error('Unknown Weblate role');
    if (!permissions.includes(true)) continue;
    counts[locale] = new Set(
      users
        .filter(
          (account) =>
            account.is_active &&
            !account.is_superuser &&
            account.groups.some((ref) => pointsTo(ref, `groups/${team.id}/`)),
        )
        .map((account) => account.username),
    ).size;
  }
  return counts;
}

@Injectable()
export class WeblateReviewerMetrics {
  private last?: { observedAt: string; counts: ReviewerCounts };
  private nextAttempt = 0;
  private refresh?: Promise<void>;

  constructor(private readonly config: ConfigService) {}

  async read(): Promise<ReviewerMetrics> {
    const token = this.config.get<string>('WEBLATE_METRICS_READ_TOKEN')?.trim();
    if (!token) return { state: 'unavailable' };
    if (this.refresh === undefined && Date.now() >= this.nextAttempt) {
      this.refresh = fetchReviewerCounts(token)
        .then((counts) => {
          this.last = { counts, observedAt: new Date().toISOString() };
          this.nextAttempt = Date.now() + freshMs;
        })
        .catch(() => {
          // Weblate errors may carry private account data in their body.
          this.nextAttempt = Date.now() + 30_000;
        })
        .finally(() => {
          this.refresh = undefined;
        });
    }
    await this.refresh;
    if (!this.last) return { state: 'unavailable' };
    const age = Date.now() - Date.parse(this.last.observedAt);
    if (age >= staleMs) return { state: 'unavailable' };
    return { state: age >= freshMs ? 'stale' : 'available', ...this.last };
  }
}
