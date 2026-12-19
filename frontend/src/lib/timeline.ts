import type {
  TimelineApiEntry,
  TimelineApiEpoch,
} from '../../types/drep-timeline';

export const TIMELINE_CATEGORIES = ['va', 'd', 'n', 'p', 'b'] as const;
export type TimelineCategory = (typeof TIMELINE_CATEGORIES)[number];
/** True when every Show chip is on, which the URL records as no category. */
export function allTimelineCategories(selected: readonly TimelineCategory[]) {
  return selected.length === TIMELINE_CATEGORIES.length;
}
const DELEGATION_TYPES = new Set([
  'delegation',
  'undelegation',
  'stake_change',
  'bundled_delegations',
]);
/** Delegation entries, including bundles: what the Delegations chip shows. */
export function isTimelineDelegation(type?: string) {
  return DELEGATION_TYPES.has(type ?? '');
}
export function timelineCategories(value: string | null): TimelineCategory[] {
  const selected = TIMELINE_CATEGORIES.filter((chip) =>
    value?.split(',').includes(chip),
  );
  return selected.length ? selected : [...TIMELINE_CATEGORIES];
}
export function toggleTimelineCategory(
  selected: readonly TimelineCategory[],
  chip: TimelineCategory,
): TimelineCategory[] {
  const next = TIMELINE_CATEGORIES.filter((value) =>
    value === chip ? !selected.includes(value) : selected.includes(value),
  );
  return next.length ? next : [...TIMELINE_CATEGORIES];
}
export function timelineEventCount(items: readonly TimelineApiEntry[]) {
  return items.reduce(
    (count, item) =>
      count +
      (item.type === 'bundled_delegations'
        ? (item.count ?? item.items?.length ?? 0)
        : 1),
    0,
  );
}
export type TimelineDisplayEpoch = TimelineApiEpoch & { emptyThrough?: number };
export function groupEmptyEpochs(
  epochs: readonly TimelineApiEpoch[],
): TimelineDisplayEpoch[] {
  const result: TimelineDisplayEpoch[] = [];
  for (const epoch of epochs) {
    const last = result.at(-1);
    if (
      !epoch.items.length &&
      last &&
      !last.items.length &&
      (last.emptyThrough ?? last.epochNo) === epoch.epochNo + 1
    )
      last.emptyThrough = epoch.epochNo;
    else result.push({ ...epoch });
  }
  return result;
}
export function historicalMagnitude(item: TimelineApiEntry): bigint | null {
  const value = item.deltaLovelace ?? item.total_stake;
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) return null;
  const amount = BigInt(value);
  return amount < BigInt(0) ? -amount : amount;
}
export function orderedBundleMembers(items: readonly TimelineApiEntry[]) {
  return items.toSorted((a, b) => {
    const left = historicalMagnitude(a),
      right = historicalMagnitude(b);
    if (left === null) return right === null ? a.id.localeCompare(b.id) : 1;
    if (right === null) return -1;
    if (left === right) return a.id.localeCompare(b.id);
    return left > right ? -1 : 1;
  });
}
export function timelineNoteId(id: string) {
  return id.replace(/^note-/, '');
}
export function epochHeadingId(epoch: number) {
  return `timeline-epoch-${epoch}`;
}
export function timelineCursor(
  value: string | null | undefined,
): string | undefined {
  if (!value || !/^(0|[1-9]\d*)(?:_(?:older|newer))?$/.test(value))
    return undefined;
  const epoch = Number(value.split('_')[0]);
  return Number.isSafeInteger(epoch) ? String(epoch) : undefined;
}
