'use client';
import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { GroupTreasuryContracts } from '@/components/budget/TreasuryContracts';
import { useTrackingTranslations } from '@/components/budget/useTrackingTranslations';
import { Button } from '@/components/ui/Button';
import { groupContractsSchema } from '@/lib/treasuryTracking';
import axiosInstance from '@/services/axiosInstance';

/** The treasury contracts of a group, over all of its cycles (#872). */
export function MboTreasuryContracts({
  group,
  cycles,
}: {
  group: string;
  cycles: readonly { slug: string; label: string }[];
}) {
  const t = useTrackingTranslations();
  const id = useId();
  const query = useQuery({
    queryKey: ['group-treasury-contracts', group],
    queryFn: async ({ signal }) => {
      const { data } = await axiosInstance.get<unknown>(
        `/funding-groups/${encodeURIComponent(group)}/contracts`,
        { signal },
      );
      const parsed = groupContractsSchema.parse(data);
      if (parsed.group !== group) throw new Error('Contracts scope mismatch');
      return parsed;
    },
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  // Most groups have no contract, so nothing is announced before it is known.
  if (query.isPending || query.data?.contracts.length === 0) return null;
  return (
    <section
      aria-labelledby={id}
      data-group-contracts
      className="gap-space-4 flex min-w-0 flex-col"
    >
      <h2 id={id} className="type-title-lg">
        {t('contracts.title')}
      </h2>
      {query.data ? (
        <GroupTreasuryContracts
          data={query.data}
          cycleLabels={Object.fromEntries(
            cycles.map(({ slug, label }) => [slug, label]),
          )}
        />
      ) : (
        <>
          <p role="status" className="type-body-small">
            {t('contracts.failed')}
          </p>
          <div>
            <Button
              pending={query.isFetching}
              pendingLabel={t('contracts.loading')}
              onClick={() => void query.refetch()}
            >
              {t('contracts.retry')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
