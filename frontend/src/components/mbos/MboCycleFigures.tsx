'use client';

import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { CycleFiguresCards } from '@/components/budget/CycleFigures';
import {
  CycleSummaryCards,
  hasFailure,
  SummaryFigure,
} from '@/components/budget/CycleSummary';
import { MandateActionCard } from '@/components/budget/MandateActionCard';
import { Button } from '@/components/ui/Button';
import { cx, outlinedControl } from '@/components/ui/classes';
import { cycleSummaryResponseQuery } from '@/hooks/useCycleSummary';
import { fundingCycleQuery } from '@/hooks/useFundingCycle';
import { cycleFiguresSchema } from '@/services/cycleFigures.schema';
import {
  assertCycleScope,
  parseCycleSummary,
} from '@/services/cycleSummary.schema';
import { fundingCycleSchema } from '@/lib/fundingGroups';
import type { MboGroup } from '@/lib/mboGroups';
import type { CycleSummary } from '@/services/cycleSummary.types';
import { MboSourceLine } from './MboSourceLine';

type Scope = { group: MboGroup; cycle: MboGroup['cycles'][number] };

const cycleQuery = ({ group, cycle }: Scope) => ({
  ...cycleSummaryResponseQuery(group.slug, cycle.slug),
  staleTime: 60_000,
  refetchOnWindowFocus: false,
});

/**
 * Stable, validated projections of the shared response. Inline selectors
 * would re-run the schema parse on every render of each observer.
 */
function useScopedSelects({ group, cycle }: Scope) {
  return useMemo(
    () => ({
      summary: (data: unknown) =>
        assertCycleScope(parseCycleSummary(data), group.slug, cycle.slug),
      charts: (data: unknown) =>
        assertCycleScope(
          cycleFiguresSchema.parse(data),
          group.slug,
          cycle.slug,
        ),
    }),
    [group.slug, cycle.slug],
  );
}

const cycleMetadata = fundingCycleSchema.pick({
  cycle: true,
  mandateAction: true,
});

export function MboCycleFigures({ group, cycle }: Scope) {
  const t = useTranslations('mboDetail');
  const figures = useTranslations('cycleFigures');
  const id = useId();
  const selectMetadata = useCallback(
    (data: { group?: { slug: string } | null }) => {
      const parsed = cycleMetadata.parse(data);
      if (parsed.cycle.slug !== cycle.slug || data.group?.slug !== group.slug)
        throw new Error('Cycle metadata scope mismatch');
      return parsed;
    },
    [group.slug, cycle.slug],
  );
  const metadata = useQuery({
    ...fundingCycleQuery(group.slug, cycle.slug),
    retry: false,
    select: selectMetadata,
  });
  const select = useScopedSelects({ group, cycle });
  // Two validated projections: an invalid chart does not hide usable cards.
  const summary = useQuery({
    ...cycleQuery({ group, cycle }),
    select: select.summary,
  });
  const charts = useQuery({
    ...cycleQuery({ group, cycle }),
    select: select.charts,
  });
  const kind = summary.data?.kind;
  const steps = metadata.isError ? undefined : metadata.data?.cycle.steps;
  const metadataFailed = metadata.isError;
  const partial =
    !summary.isError &&
    (hasFailure(summary.data) || hasFailure(charts.data?.series));
  const retryFigures = summary.isError || partial || charts.isError;
  const open =
    metadata.data?.cycle.state === 'open' ||
    metadata.data?.cycle.state === 'not-started';
  let fallbackKind: CycleSummary['kind'] = 'closed-per-proposal';
  // Only a record of past payments has cycles and no funding model.
  if (group.fundingSummary?.state === 'not-applicable')
    fallbackKind = 'historical-record';
  else if (group.fundingSummary?.model === 'lump-sum')
    fallbackKind = 'lump-sum';
  else if (open) fallbackKind = 'open-per-proposal';
  let summaryStatus = '';
  if (summary.isError) summaryStatus = t('cycleSummaryUnavailable');
  else if (partial) summaryStatus = t('cycleSummaryPartial');
  else if (!summary.isPending) summaryStatus = figures('wholeCycle');
  return (
    <>
      {!metadataFailed && (
        <MandateActionCard mandate={metadata.data?.mandateAction} />
      )}
      {metadataFailed && (
        <p role="status" className="type-body-small">
          {t('cycleDetailsUnavailable')}
        </p>
      )}
      <section
        aria-labelledby={id}
        className="gap-space-4 flex min-w-0 flex-col"
      >
        <h2 id={id} className="type-title-lg">
          {figures('title')}
        </h2>
        <p className="type-body-small" role="status">
          {summaryStatus}
        </p>
        <CycleSummaryCards
          embedded
          data={summary.data}
          error={summary.isError}
          loading={summary.isPending}
          groupName={group.name}
          cycleLabel={cycle.label}
          steps={steps}
          stepsFailed={kind === 'open-per-proposal' && metadataFailed}
          fallbackKind={fallbackKind}
        />
        {charts.isError && !summary.isError && (
          <p role="status">{figures('failed')}</p>
        )}
        {(retryFigures || metadataFailed) && (
          <div>
            <Button
              pending={summary.isFetching || metadata.isFetching}
              pendingLabel={figures('loading')}
              onClick={() => {
                if (retryFigures) void summary.refetch();
                if (metadataFailed) void metadata.refetch();
              }}
            >
              {t('retryCycleSummary')}
            </Button>
          </div>
        )}
        {charts.data && !charts.isError && (
          <CycleFiguresCards
            key={cycle.slug}
            selectedOnly
            data={{ summary: charts.data, rounds: [] }}
            groupName={group.name}
            steps={steps}
          />
        )}
      </section>
    </>
  );
}

const metricLabels = {
  awarded_ada: 'awardedSource',
  distributed_ada: 'distributed',
  returned_ada: 'returned',
  lump_sum_ada: 'received',
  awards_count: 'awards',
} as const;

export function MboCycleSources({ group, cycle }: Scope) {
  const t = useTranslations('mboDetail');
  const summaryCopy = useTranslations('cycleSummary');
  const figures = useTranslations('cycleFigures');
  const select = useScopedSelects({ group, cycle });
  const query = useQuery({
    ...cycleQuery({ group, cycle }),
    select: select.summary,
  });
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const rows = query.isError ? [] : (query.data?.bySource ?? []);
  const returns =
    query.data && 'returnedToTreasury' in query.data.cards
      ? query.data.cards.returnedToTreasury
      : undefined;
  let sourceStatus = t(rows.length ? 'comparisonScope' : 'noComparison');
  if (query.isError) sourceStatus = t('comparisonUnavailable');
  else if (query.isPending) sourceStatus = figures('loading');
  return (
    <Collapsible open={expanded} onOpenChange={setExpanded} className="min-w-0">
      <CollapsibleTrigger
        ref={trigger}
        className={cx(
          outlinedControl,
          'rounded-pill px-space-4 min-h-11 whitespace-normal',
        )}
      >
        {t(expanded ? 'sourceComparison' : 'showComparison')}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="gap-space-4 pt-space-4 flex min-w-0 flex-col">
          <p role="status" className="type-body-small">
            {sourceStatus}
          </p>
          {rows.map((row) => {
            const label = Object.hasOwn(metricLabels, row.metric)
              ? summaryCopy(
                  metricLabels[row.metric as keyof typeof metricLabels],
                )
              : row.metric;
            const sources = new Map(
              [
                row.primary.source,
                ...row.reports.map(({ figure }) => figure.source),
              ]
                .filter((source) => source !== null)
                .map((source) => [
                  JSON.stringify([source.url, source.name, source.readAt]),
                  source,
                ]),
            );
            const coverage =
              row.metric === 'returned_ada' && returns && 'value' in returns
                ? returns.value.scanned
                : undefined;
            return (
              <div
                key={row.metric}
                className="gap-space-2 flex min-w-0 flex-col wrap-anywhere"
              >
                <h3 className="type-title-sm">{label}</h3>
                <SummaryFigure
                  figure={row.primary}
                  metric={label}
                  comparison={row}
                  amount={row.metric.endsWith('_ada')}
                  groupName={group.name}
                  showSource
                />
                {coverage && <p className="type-body-small">{coverage}</p>}
                {Array.from(sources, ([key, source]) => (
                  <MboSourceLine
                    key={key}
                    label={source.name}
                    url={source.url}
                    readAt={source.readAt}
                  />
                ))}
              </div>
            );
          })}
          <div>
            <Button
              variant="text"
              onClick={() => {
                trigger.current?.focus();
                setExpanded(false);
              }}
            >
              {t('hideComparison')}
            </Button>
          </div>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
