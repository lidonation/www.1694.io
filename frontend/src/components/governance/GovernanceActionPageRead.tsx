'use client';

import { useState, type ReactNode } from 'react';
import type { ActionRead } from '@/services/requests/governanceActions.contract';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import type { ActionFrameLabels } from './GovernanceActionFrame';
import { ActionPageError } from './ActionPageError';
import { GovernanceActionDetail } from './GovernanceActionDetail';

type Result = ActionRead<GovernanceActionDetailRecord>;
/** The last record read, and whether it must still be shown as stale. */
type Snapshot = {
  record: GovernanceActionDetailRecord;
  whoVoted?: ReactNode;
  stale: boolean;
};

/**
 * Only an explicit `stale: false` read clears the warning. A failed read keeps
 * the last record (fresh or stale) and marks it stale, so a failed refresh
 * never replaces visible cards with the error page; a definitive 404 drops it.
 */
function nextSnapshot(
  previous: Snapshot | null,
  result: Result,
  whoVoted: ReactNode | undefined,
): Snapshot | null {
  if (result.kind === 'not-found') return null;
  if (result.kind !== 'ok') return previous && { ...previous, stale: true };
  return {
    record: result.data,
    whoVoted: whoVoted ?? previous?.whoVoted,
    stale: result.data.stale ?? previous?.stale ?? false,
  };
}

export function GovernanceActionPageRead({
  id,
  result,
  labels,
  copyUrl,
  network,
  whoVoted,
}: {
  id: string;
  result: Result;
  labels: ActionFrameLabels;
  copyUrl: string;
  network: 'mainnet' | 'preview';
  whoVoted?: ReactNode;
}) {
  const [lastRead, setLastRead] = useState(() => ({
    id,
    result,
    whoVoted,
    snapshot: nextSnapshot(null, result, whoVoted),
  }));
  let { snapshot } = lastRead;
  if (
    lastRead.id !== id ||
    lastRead.result !== result ||
    lastRead.whoVoted !== whoVoted
  ) {
    // Guarded prop-update pattern: derive during render, no effect flash.
    snapshot = nextSnapshot(
      lastRead.id === id ? snapshot : null,
      result,
      whoVoted,
    );
    setLastRead({ id, result, whoVoted, snapshot });
  }
  if (!snapshot)
    return (
      <ActionPageError
        status={result.kind === 'not-found' ? 404 : 503}
        id={id}
      />
    );
  const record =
    snapshot.stale && snapshot.record.stale !== true
      ? { ...snapshot.record, stale: true }
      : snapshot.record;
  return (
    <GovernanceActionDetail
      record={record}
      labels={labels}
      copyUrl={copyUrl}
      network={network}
      whoVoted={snapshot.whoVoted}
    />
  );
}
