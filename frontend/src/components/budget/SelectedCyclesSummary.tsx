'use client';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { cycleSummaryQuery } from '@/hooks/useCycleSummary';
import { combineCycleSummaries } from '@/lib/combineCycleSummaries';
import type { CycleSummary } from '@/services/cycleSummary.types';
import { CycleSummaryCards, CycleSummaryRegion } from './CycleSummary';
import { useSummaryTranslations } from './useSummaryTranslations';

type SelectedCycle = {
  slug: string;
  label: string;
  fallbackKind: CycleSummary['kind'];
};

/** The totals of the selected cycles, or a labelled set for each when they cannot be added. */
export function SelectedCyclesSummary({
  group,
  groupName,
  cycles,
}: {
  group: string;
  groupName: string;
  cycles: readonly SelectedCycle[];
}) {
  const t = useSummaryTranslations();
  const locale = useLocale();
  const client = useQueryClient();
  const several = cycles.length > 1;
  const reads = useQueries({
    queries: (several ? cycles : []).map(({ slug }) => ({
      ...cycleSummaryQuery(client, group, slug),
      retry: false,
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    })),
  });
  if (several) {
    const title = t('totals', {
      cycles: new Intl.ListFormat(locale, { type: 'conjunction' }).format(
        cycles.map(({ label }) => label),
      ),
    });
    if (reads.some((read) => read.isPending))
      return (
        <CycleSummaryCards
          groupName={groupName}
          fallbackKind={cycles[0].fallbackKind}
          loading
        />
      );
    const known = reads.flatMap(({ data }) => data ?? []);
    const combined =
      known.length === cycles.length ? combineCycleSummaries(known) : null;
    if (combined)
      return (
        <CycleSummaryCards
          groupName={groupName}
          title={title}
          data={combined}
        />
      );
  }
  return (
    <div className="gap-space-5 flex flex-col">
      {cycles.map(({ slug, label, fallbackKind }) => (
        <CycleSummaryRegion
          key={slug}
          group={group}
          cycle={slug}
          groupName={groupName}
          cycleLabel={label}
          fallbackKind={fallbackKind}
          title={several ? label : undefined}
          // A retry here would make the read above pending and unmount this, forever.
          retryOnMount={!several}
        />
      ))}
    </div>
  );
}
