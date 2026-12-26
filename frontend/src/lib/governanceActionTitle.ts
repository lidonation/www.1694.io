import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';

/** The title the action page may show; null when its metadata was not read. */
export function shownActionTitle({
  title,
  anchor,
}: Pick<GovernanceActionDetailRecord, 'title' | 'anchor'>): string | null {
  return anchor.state === 'unreachable' ? null : title || null;
}
