import {
  isCancelledError,
  type Query,
  type QueryClient,
} from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { readPublicEnv } from '../publicEnv';
import {
  answerKind,
  isGoneAnswer,
  isOlderThan,
  isRealAnswer,
  offlineAges,
  offlineAnswer,
  UnreachableError,
} from './rules';
import {
  isPartSaved,
  partFresh,
  partSaved,
  savedPageTime,
  savedViewChanged,
} from './savedView';
import {
  deleteAnswer,
  readAnswer,
  saveAnswer,
  tidyAnswers,
  wipeNumber,
  type SavedAnswer,
} from './store';

/** Answers of another release may have another shape, so they are dropped. */
export const releaseOf = () =>
  `${readPublicEnv('releaseVersion')}+${readPublicEnv('buildNumber')}`;

export function isExpired({ key, data, savedAt, release }: SavedAnswer) {
  const rule = offlineAnswer(key);
  return (
    !rule ||
    release !== releaseOf() ||
    Date.now() - savedAt >=
      offlineAges[answerKind(rule, data) === 'text' ? 'text' : 'live'].remove
  );
}

const wasUnreachable = (error: unknown) =>
  !isCancelledError(error) &&
  (error instanceof UnreachableError ||
    (isAxiosError(error) && !error.response && error.code !== 'ERR_CANCELED'));

const isStale = (data: unknown) => {
  const { stale, gatewayStale } = (data ?? {}) as Record<string, unknown>;
  return stale === true || gatewayStale === true;
};

/**
 * Keeps the listed answers on the device and gives one back when the network
 * fails (#897). Returns the clean-up.
 */
export function keepAnswers(client: QueryClient): () => void {
  const cache = client.getQueryCache();
  /** The wipe number each request started under, so a late answer is not saved. */
  const started = new Map<string, Promise<number>>();
  // Effects run from the inside out, so the first requests are already under way.
  const first = wipeNumber();
  first.catch(() => {});

  async function save(query: Query) {
    const under = started.get(query.queryHash) ?? first;
    const { data, dataUpdatedAt: savedAt } = query.state;
    const { queryHash: hash, queryKey: key } = query;
    await saveAnswer(
      { hash, key, data, savedAt, release: releaseOf() },
      await under,
    );
  }

  async function restore(query: Query) {
    const rule = offlineAnswer(query.queryKey);
    const saved = rule && (await readAnswer(query.queryHash));
    if (!saved) return;
    if (isExpired(saved)) return deleteAnswer(saved.hash);
    const kind = answerKind(rule, saved.data);
    // Old figures beside text are hidden by the page that holds both. Anywhere
    // else there is nothing to tell them apart, so they are not shown.
    if (
      kind !== 'text' &&
      isOlderThan(saved.savedAt, offlineAges.live.hide) &&
      (kind === 'live' || savedPageTime() === undefined)
    )
      return;
    const { data, dataUpdatedAt } = query.state;
    if (data !== undefined && dataUpdatedAt >= saved.savedAt) return;
    client.setQueryData(query.queryKey, saved.data, {
      updatedAt: saved.savedAt,
    });
    partSaved(saved.hash, {
      at: saved.savedAt,
      kind,
      stale: isStale(saved.data),
      used: () => query.getObserversCount() > 0,
    });
  }

  const ignore = () => {};
  tidyAnswers(isExpired).catch(ignore);
  return cache.subscribe((event) => {
    const { query } = event;
    if (event.type === 'observerAdded' || event.type === 'observerRemoved') {
      if (isPartSaved(query.queryHash)) savedViewChanged();
      return;
    }
    if (event.type !== 'updated' || !offlineAnswer(query.queryKey)) return;
    const { action } = event;
    if (action.type === 'fetch') {
      const under = wipeNumber();
      under.catch(ignore);
      started.set(query.queryHash, under);
    } else if (action.type === 'success' && !action.manual) {
      if (isRealAnswer(action.data)) {
        partFresh(query.queryHash);
        save(query).catch(ignore);
      } else if (isGoneAnswer(action.data))
        deleteAnswer(query.queryHash).catch(ignore);
      started.delete(query.queryHash);
    } else if (action.type === 'failed' || action.type === 'error') {
      const { error } = action;
      if (isAxiosError(error) && [404, 410].includes(error.response?.status))
        deleteAnswer(query.queryHash).catch(ignore);
      else if (wasUnreachable(error)) restore(query).catch(ignore);
    }
  });
}

/**
 * Removes what the reader's account asked for from memory. Runs after React has
 * let go of the queries that belong to the ended session.
 */
export function forgetPersonalAnswers(client: QueryClient) {
  setTimeout(() =>
    client.removeQueries({
      type: 'inactive',
      predicate: ({ queryKey }) => !offlineAnswer(queryKey),
    }),
  );
}
