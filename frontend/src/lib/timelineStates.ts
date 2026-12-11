import type {
  DRepTimelinePage,
  TimelineApiEpoch,
} from '../../types/drep-timeline';
import { timelineVoteReference } from './governanceReference';
import type { TimelineVoteSource } from './governanceReference.types';

export function timelineIsStale(
  page: Pick<DRepTimelinePage, 'updatedAt' | 'epoch' | 'chainEpoch'>,
  now: number,
) {
  const updated = page.updatedAt ? Date.parse(page.updatedAt) : NaN;
  return (
    (Number.isFinite(updated) && now - updated > 24 * 60 * 60 * 1000) ||
    (typeof page.epoch === 'number' &&
      typeof page.chainEpoch === 'number' &&
      page.chainEpoch - page.epoch >= 2)
  );
}

export function timelineMissingDetails(epochs: readonly TimelineApiEpoch[]) {
  return epochs.some((epoch) =>
    epoch.items.some((entry) => {
      if (entry.type !== 'voting_activity') return false;
      const reference = timelineVoteReference(
        entry as TimelineVoteSource,
        null,
      );
      return !reference.found || !reference.title;
    }),
  );
}
