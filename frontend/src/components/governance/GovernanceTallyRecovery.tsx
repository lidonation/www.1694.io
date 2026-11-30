'use client';

import { useEffect, useRef, useState } from 'react';
import { useGovernanceTallyQuery } from '@/hooks/useGovernanceTallyQuery';
import { focusRing } from '@/components/ui/classes';
import { GovernanceTallyRows } from './GovernanceTallyRows';
import type { GovernanceTally } from '../../../types/governance-tally';

export function GovernanceTallyRecovery({
  proposalId,
  tally,
  infoAction,
  muted,
}: {
  proposalId: string;
  tally: GovernanceTally;
  infoAction: boolean;
  muted: boolean;
}) {
  // Disabled until requested and never seeded: the list row is not a
  // canonical proposal tally, so it must not enter the shared cache.
  const query = useGovernanceTallyQuery(proposalId, { enabled: false });
  const [attempt, setAttempt] = useState<{
    seed: GovernanceTally;
    startedAt: number;
  } | null>(null);
  const recovered =
    attempt?.seed === tally &&
    !query.isFetching &&
    query.isSuccess &&
    query.dataUpdatedAt >= attempt.startedAt;
  const root = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (query.isFetching || !restore.current) return;
    restore.current = false;
    if (document.activeElement === document.body)
      (root.current?.querySelector('button') ?? root.current)?.focus();
  }, [query.isFetching]);
  return (
    <div ref={root} tabIndex={-1} className={focusRing}>
      <GovernanceTallyRows
        tally={recovered && query.data ? query.data : tally}
        infoAction={infoAction}
        muted={muted}
        checking={query.isFetching}
        onRetry={() => {
          if (query.isFetching) return;
          setAttempt({ seed: tally, startedAt: Date.now() });
          restore.current =
            root.current?.contains(document.activeElement) ?? false;
          void query.refetch({ cancelRefetch: false });
        }}
      />
    </div>
  );
}
