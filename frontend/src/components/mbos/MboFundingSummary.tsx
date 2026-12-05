'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { SummaryFigure } from '@/components/budget/CycleSummary';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { FigureStub } from '@/components/budget/FigureStub';
import { mboFundingRole, type MboGroup } from '@/lib/mboGroups';
import type { CycleFigure } from '@/services/cycleSummary.types';

export function MboFundingSummary({ group }: { group: MboGroup }) {
  const t = useTranslations('mboDirectory');
  const role = mboFundingRole(group);
  const summary = group.fundingSummary;
  // Combined-role records lead to separate detail measures, never a summed KPI.
  if (role === 'recipient' || role === 'both')
    return (
      <div className="gap-space-2 flex flex-col">
        <p className="type-label">{t('ownFunding')}</p>
        <p className="type-body-small">
          {t(role === 'both' ? 'bothSummary' : 'ownUnavailable')}
        </p>
      </div>
    );
  // A failed read replaces the figures; recipient and combined roles show none.
  if (summary?.state === 'unavailable' && summary.retryable)
    return (
      <div className="gap-space-2 flex flex-col">
        <p className="type-label">{t('figuresUnavailable')}</p>
        <p aria-hidden="true">—</p>
      </div>
    );
  if (summary?.state === 'not-applicable')
    return (
      <div className="gap-space-2 flex flex-col">
        <p className="type-label">{t('notApplicable')}</p>
        <p
          lang="en"
          translate="no"
          className="type-body-small text-text-secondary"
        >
          {summary.reason}
        </p>
      </div>
    );
  let figures:
    | Extract<
        NonNullable<MboGroup['fundingSummary']>,
        { state: 'available' }
      >['current']
    | undefined
    | null;
  if (summary?.state === 'available') figures = summary.current;
  else if (summary?.state === 'unavailable') figures = summary.historical;
  const data = figures?.summary;
  const metrics: {
    label: string;
    figure: CycleFigure<string | number>;
    amount: boolean;
    metric?: string;
  }[] = [];
  if (data?.kind === 'closed-per-proposal') {
    metrics.push(
      {
        label: t('awarded'),
        metric: 'awarded_ada',
        figure: data.cards.awardedAndDistributed.awarded,
        amount: true,
      },
      {
        label: t('paid'),
        metric: 'distributed_ada',
        figure: data.cards.awardedAndDistributed.paid,
        amount: true,
      },
    );
  } else if (data?.kind === 'lump-sum') {
    metrics.push(
      {
        label: t('received'),
        metric: 'lump_sum_ada',
        figure: data.cards.lumpSum.received,
        amount: true,
      },
      {
        label: t('distributed'),
        metric: 'distributed_ada',
        figure: data.cards.distribution.distributed,
        amount: true,
      },
    );
  } else if (data?.kind === 'open-per-proposal') {
    metrics.push(
      {
        label: t('submissions'),
        figure: data.cards.submissions.count,
        amount: false,
      },
      {
        label: t('requested'),
        figure: data.cards.submissions.requested,
        amount: true,
      },
    );
  }
  return (
    <div className="gap-space-3 flex min-w-0 flex-col">
      {summary && (
        <p className="type-label">
          {t(summary.model === 'lump-sum' ? 'lumpSum' : 'perProposal')}
        </p>
      )}
      {summary?.state !== 'available' && (
        <div>
          <p className="type-label">{t('currentUnavailable')}</p>
          {summary?.state === 'unavailable' && (
            <p
              lang="en"
              translate="no"
              className="type-body-small text-text-secondary"
            >
              {summary.reason}
            </p>
          )}
        </div>
      )}
      {figures && (
        <p className="type-body-small gap-space-2 flex min-w-0 flex-wrap items-center">
          <span>
            {t(figures.scope === 'Historical' ? 'historical' : 'current')}:{' '}
            <span lang="en" translate="no">
              {figures.cycle.label}
            </span>
          </span>
          <Badge kind="neutral">{t(`states.${figures.cycle.state}`)}</Badge>
        </p>
      )}
      {metrics.length > 0 ? (
        <dl className="gap-space-4 grid min-w-0 grid-cols-1 @min-[28rem]:grid-cols-2">
          {metrics.map(({ label, figure, amount, metric }) => (
            <div key={label} className="gap-space-2 flex min-w-0 flex-col">
              <dt className="type-label">{label}</dt>
              <dd className="min-w-0">
                <SummaryFigure
                  figure={figure}
                  metric={label}
                  groupName={group.name}
                  amount={amount}
                  showSource
                  comparison={
                    metric
                      ? data?.bySource.find((row) => row.metric === metric)
                      : undefined
                  }
                />
                {'value' in figure &&
                  (() => {
                    const handoff = recordHandoff(
                      figure.source.url,
                      figure.source.name,
                    );
                    return handoff ? (
                      <ExternalLink
                        handoff={handoff}
                        label={figure.source.name}
                      />
                    ) : null;
                  })()}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <FigureStub
          metric={t('fundingFigures')}
          state="not-imported"
          badgeOnly
        />
      )}
    </div>
  );
}
