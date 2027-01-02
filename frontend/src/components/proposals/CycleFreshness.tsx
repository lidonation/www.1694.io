'use client';
import { useQuery } from '@tanstack/react-query';
import { DateValue } from '@/components/formatting/Values';
import { Alert } from '@/components/ui/Alert';
import { cycleFreshnessQuery } from '@/hooks/useCycleFreshness';
import { useProposalTranslations } from '@/hooks/useProposalTranslations';
import type { FundingCycle } from '@/lib/fundingGroups';

/** When the record of one cycle was read, and a warning when that is too long ago. */
export function CycleFreshness({
  group,
  cycle,
  state,
  detailed,
  sourceNames,
  label,
}: {
  group: string;
  cycle: string;
  state?: FundingCycle['state'];
  /** The group card already says what the state of the cycle means. */
  detailed: boolean;
  sourceNames: string;
  /** Names the cycle when several are shown. */
  label?: string;
}) {
  const t = useProposalTranslations();
  const { data, isError } = useQuery({
    ...cycleFreshnessQuery(group, cycle),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const upstream = data?.basis === 'upstream-sync';
  const final = state === 'closed' && !detailed && !upstream;
  const stale =
    (state === 'open' || upstream) && data?.stale === true && !data.final;
  const read = upstream && data.readAt;
  if (!final && !stale && !read && !isError) return null;
  const date = () =>
    data?.readAt ? <DateValue value={data.readAt} /> : t('unknownDate');
  return (
    <div className="gap-space-2 flex flex-col">
      {label && <p className="type-label">{label}</p>}
      {final && <p className="type-body-small">{t('finalRecord')}</p>}
      {read && (
        <p className="type-body-small text-text-secondary">
          {t.rich(data.final ? 'upstreamFinalRead' : 'upstreamLastRead', {
            date,
          })}
        </p>
      )}
      {stale && (
        <Alert kind="warning" title={t('staleTitle')}>
          {upstream
            ? t(data.readAt ? 'upstreamStale' : 'upstreamNotSynced')
            : t.rich('staleBody', { date, source: sourceNames })}
        </Alert>
      )}
      {isError && (
        <Alert kind="warning" title={t('freshnessUnavailable')}>
          {t('freshnessUnavailableBody')}
        </Alert>
      )}
    </div>
  );
}
