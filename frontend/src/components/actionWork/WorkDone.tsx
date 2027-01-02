'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import {
  NotAvailable,
  TrackingReading,
  TrackingUnavailable,
} from '@/components/budget/TreasuryTracking';
import { useTrackingTranslations } from '@/components/budget/useTrackingTranslations';
import { OnlinePart } from '@/components/offline/OnlineOnly';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { milestonePart, weekOf } from '@/lib/milestoneTotals';
import {
  matchedProjects,
  milestoneRows,
  trackingProblem,
  type TrackingProblem,
} from '@/lib/treasuryTracking';
import type { ActionCards } from '@/services/requests/governanceActionCards.contract';
import { getGovernanceActionWork } from '@/services/requests/governanceActions';
import { ActionCard } from '@/components/governance/ActionCard';
import { WorkInCode, type OpenMilestone } from './WorkInCode';
import { WorkMilestones, type WorkProject } from './WorkMilestones';

type Treasury = ActionCards['treasury'];

function workProjects(treasury: Treasury): WorkProject[] {
  return matchedProjects(
    treasury?.tracking?.matches ?? [],
    treasury?.distribution?.contracts ?? [],
  ).flatMap(({ key, projectId, contract }) => {
    const rows = milestoneRows(contract?.milestones ?? []).map((row) => ({
      key: `${key}/${row.position}`,
      row,
    }));
    if (!contract || !rows.length) return [];
    const { title, sharedWith, evidence } = contract;
    return { key, projectId, title, sharedWith, evidence, rows };
  });
}

type MilestonesGap = TrackingProblem | 'unread' | null;
/** The states in which it is known that no milestones are published. */
const unpublished: readonly MilestonesGap[] = [null, 'wallet', 'contract'];

/** Why no milestone is listed; null when none is published for the project. */
function milestonesGap(treasury: Treasury): MilestonesGap {
  const distribution = treasury?.distribution;
  // Treasury contracts are read on Mainnet only.
  if (!distribution) return 'off';
  const problem = trackingProblem(distribution);
  if (problem) return problem;
  const projects = matchedProjects(
    treasury.tracking?.matches ?? [],
    distribution.contracts,
  );
  // A list that cannot be read is left out of the answer.
  return projects.some(({ contract }) => !contract?.milestones)
    ? 'unread'
    : null;
}

/** Opens what changed last. A replaced milestone is never the news. */
function lastChanged(projects: readonly WorkProject[]) {
  const [latest] = projects
    .flatMap(({ rows }) => rows)
    .filter(({ row }) => milestonePart(row.state))
    .sort((a, b) => Date.parse(b.row.changedAt) - Date.parse(a.row.changedAt));
  return latest?.key ?? null;
}

function eventWeeks(projects: readonly WorkProject[], open: string | null) {
  for (const { rows, evidence } of projects) {
    const row = rows.find(({ key }) => key === open)?.row;
    if (!row) continue;
    const text = evidence?.milestones.find(
      ({ position }) => position === row.position,
    );
    const moments = [
      row.changedAt,
      ...(text?.submissions ?? []).map(({ date }) => date),
      ...(text?.approvals ?? []).map(({ date }) => date),
    ];
    return { position: row.position, weeks: new Set(moments.map(weekOf)) };
  }
  return null;
}

function Milestones({
  treasury,
  projects,
  open,
  onOpen,
}: {
  treasury: Treasury;
  projects: readonly WorkProject[];
  open: string | null;
  onOpen: (key: string | null) => void;
}) {
  const t = useTranslations('governanceActionWork');
  const reading = treasury?.distribution?.reading;
  const gap = milestonesGap(treasury);
  const problem = gap === 'unread' ? null : gap;
  return (
    <ActionCard title={t('milestones')}>
      {projects.length > 0 && (
        <WorkMilestones projects={projects} open={open} onOpen={onOpen} />
      )}
      {!projects.length && problem && (
        <TrackingUnavailable problem={problem} reading={reading} />
      )}
      {!projects.length && gap === 'unread' && <NotAvailable />}
      {!projects.length && !gap && (
        <p className="type-body-small">{t('noMilestones')}</p>
      )}
      {!problem && reading && <TrackingReading reading={reading} />}
    </ActionCard>
  );
}

/** What came of an enacted treasury withdrawal. Mounted when its tab opens (#980). */
export function WorkDone({ id, treasury }: { id: string; treasury: Treasury }) {
  const t = useTranslations('governanceActionWork');
  const tracking = useTrackingTranslations();
  const projects = useMemo(() => workProjects(treasury), [treasury]);
  const [open, setOpen] = useState(() => lastChanged(projects));
  const work = useQuery({
    queryKey: ['governance-action-work', id],
    queryFn: async ({ signal }) => {
      const answer = await getGovernanceActionWork(id, signal);
      if (answer.kind !== 'ok') throw new Error('Work done is unavailable');
      return answer.data;
    },
    staleTime: 5 * 60_000,
  });
  const events = eventWeeks(projects, open);
  const milestone: OpenMilestone | null = events && {
    name: tracking('milestone', { position: events.position }),
    weeks: events.weeks,
  };
  const { data } = work;
  if (
    data &&
    !projects.length &&
    unpublished.includes(milestonesGap(treasury)) &&
    !data.repositories.length &&
    !data.progressPages.length
  )
    return <p className="type-body">{t('nothing')}</p>;
  return (
    <div className="gap-space-6 flex min-w-0 flex-col" data-work-done>
      <Milestones
        treasury={treasury}
        projects={projects}
        open={open}
        onOpen={setOpen}
      />
      <OnlinePart title={t('code')}>
        {data && <WorkInCode data={data} milestone={milestone} />}
        {!data && work.isError && (
          <StatePanel
            title={t('failedTitle')}
            actions={[
              {
                children: t('retry'),
                variant: 'secondary',
                disabled: work.isFetching,
                onClick: () => work.refetch(),
              },
            ]}
          >
            {t('failed')}
          </StatePanel>
        )}
        {!data && !work.isError && (
          <div role="status" data-work-loading>
            <span className="sr-only">{t('loading')}</span>
            <Skeleton className="rounded-large h-80 w-full" />
          </div>
        )}
      </OnlinePart>
    </div>
  );
}
