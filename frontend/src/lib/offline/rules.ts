import {
  offlineAges,
  offlineAnswers,
  offlinePageLimit,
  offlinePages,
  offlineStandIn,
  type OfflineAnswer,
  type OfflineKeyPart,
} from '../../../../backend/src/common/offline-allowlist.contract';
import { locales } from '@/constants/locales';
import type { DocumentPublicEnv } from '@/lib/publicEnv';

/**
 * The pages and ages as plain data, because the service worker cannot import
 * them (#897). `/api/push-worker` writes them into the worker.
 */
export function workerRules(release: DocumentPublicEnv) {
  const language = `/(?:${locales.variants.join('|')})`;
  const pattern = (path: string, except: readonly string[] = []) =>
    path
      .replace(/[.]/g, '\\.')
      .replace(
        /\[[^\]]+\]/,
        `${except.length ? `(?!(?:${except.join('|')})(?:/|$))` : ''}[^/]+`,
      );
  const standIn = offlinePages.find(
    ({ path }) => path === offlineStandIn.path,
  )!;
  return {
    release: {
      releaseVersion: release.releaseVersion,
      buildNumber: release.buildNumber,
    },
    ages: offlineAges,
    limit: offlinePageLimit,
    pages: offlinePages.map(({ path, query, kind, except }) => ({
      path: `^${language}${pattern(path, except)}$`,
      query,
      kind,
    })),
    standIn: `^(${language}${pattern(standIn.path, standIn.except)})/(?:${offlineStandIn.tabs.join('|')})$`,
  };
}

const segments = (path: string) => path.replace(/^\/|\/$/g, '').split('/');
const listedRoutes = offlineAnswers.flatMap(({ routes }) =>
  routes.map(segments),
);

/** A listed route answers everyone alike, so it is asked without cookies. */
export function isOfflineRoute(url: string | undefined, method = 'get') {
  if (!url || method.toLowerCase() !== 'get' || /^(?:[a-z]+:)?\/\//i.test(url))
    return false;
  const parts = segments(url.split('?')[0]);
  return listedRoutes.some(
    (route) =>
      route.length === parts.length &&
      route.every((part, at) =>
        part.startsWith(':') ? parts[at] !== '' : part === parts[at],
      ),
  );
}
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 2048;
const parts: Record<OfflineKeyPart, (value: unknown) => boolean> = {
  // Never the reader's own stake address.
  id: (value) =>
    (text(value) && !/^stake(_test)?1/i.test(value)) ||
    (typeof value === 'number' && Number.isSafeInteger(value)),
  text: (value) => text(value) && !/^stake(_test)?1/i.test(value),
  url: text,
  page: (value) => Number.isSafeInteger(value) && Number(value) > 0,
  filters: (value) =>
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.entries(value).every(
      ([name, chosen]) =>
        ['vote', 'actionType', 'status'].includes(name) &&
        (chosen === undefined || text(chosen)),
    ),
};

/** The rule for a query, or nothing for any key that is not listed exactly. */
export function offlineAnswer(
  key: readonly unknown[],
): OfflineAnswer | undefined {
  return offlineAnswers.find(({ key: [name, ...shape] }) => {
    const values = key.slice(1);
    return (
      key[0] === name &&
      values.length <= shape.length &&
      shape.every((kind, at) => {
        if (at >= values.length) return kind.endsWith('?');
        return parts[kind.replace('?', '') as OfflineKeyPart](values[at]);
      })
    );
  });
}

/** The answer itself says that the record does not exist. */
export const isGoneAnswer = (data: unknown) =>
  (data as { status?: unknown } | null | undefined)?.status === 'not-found';

/** False for an answer that says it failed or repeats an earlier copy. */
export function isRealAnswer(data: unknown): boolean {
  if (data === null || data === undefined) return false;
  if (typeof data !== 'object' || !('status' in data)) return true;
  const { status, value } = data as { status: unknown; value?: unknown };
  if (status === 'failed' || status === 'not-found') return false;
  return !(value as { sourceFailed?: boolean } | undefined)?.sourceFailed;
}

/** The kind an answer has now: a final result keeps as long as text. */
export function answerKind(rule: OfflineAnswer, data: unknown) {
  const { final, kind } = rule;
  const result = final && (data as Record<string, unknown>)?.[final.field];
  return final && final.is.includes(String(result)) ? 'text' : kind;
}

/** A time in the future counts as too old: the clock was changed. */
export function isOlderThan(savedAt: number, age: number, now = Date.now()) {
  return savedAt > now || now - savedAt >= age;
}

export { offlineAges };

/** The source could not be read; whatever is shown stays, with its own time. */
export class UnreachableError extends Error {}
