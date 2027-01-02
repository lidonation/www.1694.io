import { hashKey, type QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { profileKind } from '@/components/profiles/profileStates';
import { budgetBallotVotersQuery } from '@/hooks/useBudgetBallotVoters';
import { cycleFreshnessQuery } from '@/hooks/useCycleFreshness';
import { cycleSummaryQuery } from '@/hooks/useCycleSummary';
import { drepBudgetBallotsQuery } from '@/hooks/useDrepBudgetBallots';
import { rationaleRateQuery } from '@/hooks/useDRepRationaleRate';
import { drepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { drepParticipationQuery } from '@/hooks/useGetDRepParticipationQuery';
import { singleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { proposalPollTallyQuery } from '@/hooks/useProposalPollTally';
import { catalystParticipationQuery } from '@/hooks/useUserCatalystParticipationQuery';
import { drepLookupId } from '@/lib/drepLookupId';
import { BUILDER_DAO_GROUP, BUILDER_DAO_ROUNDS } from '@/lib/fundingGroups';
import { profileTabPath, profileTabsFor } from '@/lib/profileTabs';
import {
  closedUpstreamPoll,
  proposalPath,
  proposalSourceId,
} from '@/lib/proposalDetail';
import { supportsPoll } from '@/lib/proposalScope';
import { getDRepGovActionsVotes } from '@/services/requests/getDRepGovActionsVotes';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
import { releaseOf } from './answers';
import {
  addressOf,
  discard,
  itemUrl,
  problemOf,
  savedItemsChanged,
  savedList,
  savedSince,
  SaveError,
  type ItemTarget,
  type SaveProblem,
} from './items';
import { isRealAnswer, offlineAnswer } from './rules';
import {
  changeSavedItems,
  saveAnswer,
  savedItems,
  setKeepsItems,
  wipeNumber,
  type SavedItem,
} from './store';
import { loadedFiles, tidySavedPages } from './visit';

// Loaded only when something is saved: it knows every request of both pages.

export type Progress = { done: number; total: number };

const READY_MS = 10_000;
const PAGE_MS = 60_000;
/** Read moments ago for the page on screen, so not asked for again. */
const JUST_READ_MS = 30_000;
const AT_ONCE = 4;
const RETRIES = 3;

type ItemQuery = {
  queryKey: readonly unknown[];
  queryFn: (context: { signal: AbortSignal }) => Promise<unknown>;
};
/** Everything an item needs, also what nobody has scrolled to or opened. */
type Parts = { paths: string[]; queries: ItemQuery[] };

const isGone = (error: unknown) =>
  isAxiosError(error) && [404, 410].includes(error.response?.status ?? 0);
/** Reads an answer now, trying again unless there is no such thing. */
const read = <T>(
  client: QueryClient,
  {
    queryKey,
    queryFn,
  }: {
    queryKey: readonly unknown[];
    queryFn: (context: { signal: AbortSignal }) => Promise<T>;
  },
) =>
  client.fetchQuery({
    queryKey,
    queryFn,
    staleTime: JUST_READ_MS,
    retry: (failures, error) =>
      navigator.onLine && failures < RETRIES && !isGone(error),
  });

const upTo = (last: number) =>
  Array.from({ length: last }, (_, index) => index + 1);
async function proposalParts(client: QueryClient, id: string): Promise<Parts> {
  const detail = await getProposalDetail(id);
  if (detail.status !== 'found' || !isRealAnswer(detail))
    throw new SaveError('failed');
  const { record, document, archive } = detail.value;
  const queries: ItemQuery[] = [];
  if (record?.cycle.state === 'open')
    queries.push(cycleFreshnessQuery(record.group.slug, record.cycle.slug));
  const proposer =
    document?.attributes.creator?.data?.attributes.govtool_username;
  if (proposer) queries.push(catalystParticipationQuery(proposer));
  const poll = record?.poll?.proposalId ?? proposalSourceId(detail.value, id);
  if (
    poll &&
    !archive &&
    supportsPoll(record?.group) &&
    !closedUpstreamPoll(record)
  )
    queries.push(proposalPollTallyQuery(poll));
  if (record?.group.slug === BUILDER_DAO_GROUP)
    for (const round of BUILDER_DAO_ROUNDS)
      queries.push(cycleSummaryQuery(client, record.group.slug, round));
  const ballot = record?.upstreamText && record.ekklesiaId;
  if (ballot) {
    queries.push(proposalPollTallyQuery(ballot, 'ekklesia'));
    const first = await ifThere(
      read(client, budgetBallotVotersQuery(ballot, 1)),
    );
    for (const page of upTo(first?.meta.totalPages ?? 0))
      queries.push(budgetBallotVotersQuery(ballot, page));
  }
  return { paths: [proposalPath(id)], queries };
}

async function drepParts(client: QueryClient, id: string): Promise<Parts> {
  const drep = await read(client, singleDRepQuery(id));
  const paths: string[] = [profileTabPath(id)];
  const queries: ItemQuery[] = [singleDRepQuery(id)];
  if (profileKind(drep) !== 'automatic') {
    queries.push(drepParticipationQuery(id), rationaleRateQuery(id));
    if (drep.metadata?.json_metadata == null)
      queries.push(drepMetadataQuery(id));
  }
  if (profileTabsFor(id).includes('votes')) {
    queries.push(drepBudgetBallotsQuery(id));
    const votes = profileTabPath(id, 'votes');
    paths.push(votes);
    const { totalPages } = await getDRepGovActionsVotes(drepLookupId(id));
    // The tab itself has no page in its address, but the link back to it does.
    if (totalPages > 1)
      paths.push(...upTo(totalPages).map((page) => `${votes}?page=${page}`));
  }
  return { paths, queries };
}

/** Nothing when the server says that there is no such thing. */
async function ifThere<T>(answer: Promise<T>): Promise<T | undefined> {
  try {
    return await answer;
  } catch (error) {
    if (isGone(error)) return undefined;
    throw error;
  }
}

/** Asks the worker to save one page, and waits until it has. */
async function keepPage(url: string): Promise<{ missing: boolean }> {
  const { serviceWorker } = navigator;
  if (process.env.NODE_ENV !== 'production' || !serviceWorker)
    throw new SaveError('blocked');
  // Never ready where the browser refuses workers.
  const active = await within(
    READY_MS,
    'blocked',
    serviceWorker.ready.then((registration) => registration.active),
  );
  const { port1, port2 } = new MessageChannel();
  const answer = new Promise<{
    state: 'saved' | SaveProblem;
    missing: boolean;
  }>((resolve) => (port1.onmessage = ({ data }) => resolve(data)));
  active?.postMessage({ type: 'keep', url, files: loadedFiles() }, [port2]);
  try {
    const { state, missing } = await within(PAGE_MS, 'failed', answer);
    if (state !== 'saved') throw new SaveError(state);
    return { missing };
  } finally {
    port1.close();
  }
}

async function within<T>(ms: number, problem: SaveProblem, work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SaveError(problem)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Reads and saves one answer. Returns its hash, or nothing if there is none. */
async function keepAnswer(client: QueryClient, query: ItemQuery, wipe: number) {
  const key = query.queryKey;
  if (!offlineAnswer(key)) throw new Error(`Not listed: ${String(key[0])}`);
  const data = await ifThere(read(client, query));
  if (data === null || data === undefined) return undefined;
  if (!isRealAnswer(data)) throw new SaveError('failed');
  const hash = hashKey(key);
  await saveAnswer(
    {
      hash,
      key,
      data,
      savedAt: client.getQueryState(key)?.dataUpdatedAt ?? Date.now(),
      release: releaseOf(),
    },
    wipe,
  );
  return hash;
}

/**
 * Saves an item with every part, or says why not. A copy saved earlier stays
 * when this fails. An item removed meanwhile stays removed.
 */
export async function saveItem(
  client: QueryClient,
  { kind, id, locale, title }: ItemTarget,
  onProgress: (progress: Progress) => void = () => {},
): Promise<void> {
  const wipe = await wipeNumber().catch(() => {
    throw new SaveError('blocked');
  });
  const url = itemUrl({ kind, id, locale });
  const kept: Pick<SavedItem, 'pages' | 'answers'> = { pages: [], answers: [] };
  const isListed = async () =>
    (await savedItems()).some((one) => one.url === url);
  try {
    const listed = await isListed();
    const { paths, queries } = await (
      kind === 'drep' ? drepParts : proposalParts
    )(client, id);
    const list = addressOf(locale, '/saved');
    const pages = paths.map((path) => addressOf(locale, path));
    const total = pages.length + 1 + queries.length;
    let done = 0;
    const step = () => onProgress({ done: ++done, total });
    onProgress({ done, total });

    let missing = false;
    for (const page of [list, ...pages]) {
      if ((await keepPage(page)).missing) missing = true;
      if (page !== list) kept.pages.push(page);
      step();
    }
    // The first failure stops the rest, and nothing runs on after it.
    const waiting = [...queries];
    const readers = Array.from({ length: AT_ONCE }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        try {
          const hash = await keepAnswer(client, next, wipe);
          if (hash) kept.answers.push(hash);
          step();
        } catch (error) {
          waiting.length = 0;
          throw error;
        }
      }
    });
    await Promise.allSettled(readers);
    await Promise.all(readers);
    const every = { ...kept, pages: [list, ...kept.pages] };
    if ((await savedSince(every)) === null) {
      // Removing it deleted parts that were just saved.
      if (listed && !(await isListed())) return await discard(kept);
      throw new SaveError('failed');
    }

    const item = { url, kind, id, locale, title, ...kept, list, missing };
    let earlier: SavedItem | undefined;
    let removed: boolean | undefined;
    await changeSavedItems((items) => {
      earlier = items.find((one) => one.url === url);
      removed = listed && !earlier;
      if (removed) return items;
      return earlier
        ? items.map((one) => (one === earlier ? item : one))
        : [item, ...items];
    }, wipe);
    if (removed) return await discard(kept);
    // Someone signed out meanwhile.
    if (!(await isListed())) throw new SaveError('failed');
    setKeepsItems(true);
    if (earlier) await discard(earlier);
    else tidySavedPages();
  } catch (error) {
    const problem = problemOf(error);
    // Half an item would only take the space that is short.
    if (problem === 'full') await discard(kept).catch(() => {});
    throw new SaveError(problem);
  } finally {
    savedItemsChanged();
  }
}

/**
 * A release drops every saved copy (#896), and a browser may too. What a person
 * chose is then read again at the next visit with a connection.
 */
export async function restoreItems(client: QueryClient): Promise<void> {
  if (process.env.NODE_ENV !== 'production' || !navigator.onLine) return;
  for (const { url, savedAt } of (await savedList()).items) {
    if (savedAt !== null) continue;
    // Someone may have removed it while the ones before it were read.
    const item = (await savedItems()).find((one) => one.url === url);
    if (!item) continue;
    try {
      await saveItem(client, item);
    } catch (error) {
      // Whatever stops one of these stops them all.
      if (problemOf(error) !== 'failed') return;
    }
  }
}
