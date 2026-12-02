'use client';
import { z } from 'zod';
import { AdaAmount } from '@/components/formatting/Values';
import { Link } from '@/components/ui/Link';
import { Badge } from '@/components/ui/Badge';
import { headerDestinations } from '@/components/layout/header.types';
import { FigureStub } from './FigureStub';
import { useProposalCardTranslations } from './useProposalCardTranslations';

const figure = z.union([
  z.object({
    availability: z.enum(['measured', 'reported']),
    value: z.number().finite().nonnegative(),
    unit: z.literal('ADA'),
  }),
  z.object({
    availability: z.enum(['not published', 'not imported']),
    reason: z.string(),
  }),
]);
const sourceRecord = z.object({
  title: z.string().min(1),
  group: z.object({ slug: z.string(), name: z.string() }),
  cycle: z.object({ slug: z.string(), label: z.string() }),
  requested: figure,
  awarded: figure,
  paid: figure,
});

export function SourceProposalRecord({
  record,
  loading,
  error,
}: {
  record: unknown;
  loading: boolean;
  error: boolean;
}) {
  const t = useProposalCardTranslations();
  const result = sourceRecord.safeParse(record);
  if (loading || error || !result.success)
    return (
      <div className="base_container py-space-6 gap-space-4 flex flex-col items-start">
        <h1 className="type-title-lg">{t('proposalRecord')}</h1>
        <p aria-live="polite">
          {t(loading ? 'loadingProposal' : 'proposalUnavailable')}
        </p>
        <Link href={headerDestinations.offChain}>{t('backToProposals')}</Link>
      </div>
    );
  const data = result.data;
  const query = new URLSearchParams({
    group: data.group.slug,
    cycle: data.cycle.slug,
  });
  return (
    <article className="base_container py-space-6 gap-space-5 flex min-w-0 flex-col items-start wrap-anywhere">
      <Link href={`${headerDestinations.offChain}?${query}`}>
        {t('backToProposals')}
      </Link>
      <div className="gap-space-2 flex flex-wrap">
        <Badge kind="neutral">{data.group.name}</Badge>
        <Badge kind="neutral" outlined>
          {data.cycle.label}
        </Badge>
      </div>
      <h1 className="type-title-xl">{data.title}</h1>
      <dl className="gap-space-5 tablet:grid-cols-3 grid w-full grid-cols-1">
        {(['requested', 'awarded', 'paid'] as const).map((metric) => {
          const value = data[metric];
          return (
            <div key={metric} className="gap-space-2 flex min-w-0 flex-col">
              <dt className="type-label text-text-secondary">{t(metric)}</dt>
              <dd className="type-body">
                {'value' in value ? (
                  <AdaAmount value={value.value} />
                ) : (
                  <FigureStub
                    metric={t(metric)}
                    state={
                      value.availability === 'not published'
                        ? 'not-published'
                        : 'not-imported'
                    }
                  />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </article>
  );
}
