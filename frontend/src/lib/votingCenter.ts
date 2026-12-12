import {
  choice as choiceSchema,
  type ChainStatus,
  type Choice,
  type QueueAction,
} from '@/services/requests/votingCenter';

export type QueueStatus =
  | { kind: 'notStarted' }
  | { kind: 'drafting'; choice: Choice }
  | { kind: 'voted'; vote: Choice }
  | { kind: 'changed'; vote: Choice; lean: Choice };

/** Spec 20, section 5, with decision 11: a saved choice stays on this device. */
export function queueStatus(
  chain: ChainStatus,
  draft: Choice | null,
): QueueStatus {
  if (chain.kind !== 'open') return chain;
  return draft ? { kind: 'drafting', choice: draft } : { kind: 'notStarted' };
}

export const statusFilters = ['all', 'todo', 'voted', 'changed'] as const;
export type StatusFilter = (typeof statusFilters)[number];
export const queueOrders = ['soonest', 'newest', 'signals'] as const;
export type QueueOrder = (typeof queueOrders)[number];

export function matchesFilter(status: QueueStatus, filter: StatusFilter) {
  if (filter === 'todo')
    return status.kind === 'notStarted' || status.kind === 'drafting';
  if (filter === 'voted')
    return status.kind === 'voted' || status.kind === 'changed';
  if (filter === 'changed') return status.kind === 'changed';
  return true;
}

export function countByFilter(statuses: readonly QueueStatus[]) {
  return Object.fromEntries(
    statusFilters.map((filter) => [
      filter,
      statuses.filter((status) => matchesFilter(status, filter)).length,
    ]),
  ) as Record<StatusFilter, number>;
}

/** The API sends the queue closing soonest first; the other orders keep that as the tie-break. */
export function orderQueue<T extends QueueAction>(
  rows: readonly T[],
  order: QueueOrder,
): T[] {
  const sorted = [...rows];
  if (order === 'newest')
    sorted.sort((a, b) =>
      (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''),
    );
  if (order === 'signals')
    sorted.sort((a, b) => b.signals.count - a.signals.count);
  return sorted;
}

const draftKey = (credential: string, ref: string) =>
  `1694.votingCenter.choice.v1:${credential}:${ref}`;

function storage() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readDraft(credential: string, ref: string): Choice | null {
  try {
    const parsed = choiceSchema.safeParse(
      JSON.parse(storage()?.getItem(draftKey(credential, ref)) ?? 'null'),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveDraft(credential: string, ref: string, choice: Choice) {
  try {
    storage()?.setItem(draftKey(credential, ref), JSON.stringify(choice));
  } catch {
    // A full or blocked store keeps the choice for this page only.
  }
}

export function forgetDraft(credential: string, ref: string) {
  try {
    storage()?.removeItem(draftKey(credential, ref));
  } catch {
    // Nothing was stored.
  }
}

/** Exact ada as a decimal string, so the formatter never rounds a large balance through a float. */
export function lovelaceAsAda(lovelace: string) {
  const value = BigInt(lovelace);
  const unit = BigInt(1_000_000);
  return `${value / unit}.${(value % unit).toString().padStart(6, '0')}`;
}
