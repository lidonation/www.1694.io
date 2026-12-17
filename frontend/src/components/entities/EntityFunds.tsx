'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { FigureBySource } from '@/components/budget/FigureBySource';
import { FigureStub } from '@/components/budget/FigureStub';
import type {
  FigureBySourceProps,
  StubEntity,
} from '@/components/budget/figures.types';
import type { EntityFunds, EntityFundsFigure } from '@/lib/entityProfile';

type Metric = 'awarded' | 'distributed' | 'returned';

/** Actions received with another entity are left out of a total and named beside it. */
function ExcludesShared({ count }: { count?: number }) {
  const t = useTranslations('entityProfile.funds');
  if (!count) return null;
  return (
    <p className="type-body-small text-text-secondary" data-excludes-shared>
      {t('excludesShared', { count })}
    </p>
  );
}

function Figure({
  metric,
  figure,
  entity,
}: {
  metric: string;
  figure: EntityFundsFigure;
  entity: StubEntity;
}) {
  const t = useTranslations('entityProfile.funds');
  if (figure.kind === 'not published')
    return <FigureStub metric={metric} state="not-published" entity={entity} />;
  if (figure.kind === 'not attributable')
    return (
      <FigureStub
        metric={metric}
        state="not-attributable"
        reason={t(`reasons.${figure.reason}`)}
      />
    );
  const value = { kind: 'ada', lovelace: figure.amount } as const;
  const source = figure.source;
  let chain: FigureBySourceProps['chain'] = {
    id: 'chain',
    readAt: source.kind === 'entity' ? source.recordedOn : source.readAt,
    value,
  };
  let chainLabel: string | undefined;
  if (source.kind === 'reported')
    chainLabel = source.reports.map((report) => report.name).join(', ');
  if (source.kind === 'entity') {
    chain = { ...chain, from: 'entity' };
    chainLabel = entity.name;
  }
  return (
    <>
      <FigureBySource
        metric={metric}
        groupName={entity.name}
        groupReports={false}
        showSource
        explainZero={figure.kind === 'zero'}
        chain={chain}
        chainLabel={chainLabel}
      />
      <ExcludesShared count={figure.excludesShared} />
    </>
  );
}

/** Awarded, Distributed and Returned, each with where it came from (spec 17 section 10). */
export function EntityFundsFigures({
  funds,
  entity,
}: {
  funds: EntityFunds;
  entity: StubEntity;
}) {
  const t = useTranslations('entityProfile.funds');
  const base = useId();
  const metrics: Metric[] = ['awarded', 'distributed', 'returned'];
  return (
    <div className="gap-space-4 tablet:grid-cols-3 grid min-w-0">
      {metrics.map((metric) => {
        const figure = funds[metric];
        const milestones = figure.kind === 'milestones' ? figure : null;
        const label = t(milestones ? 'milestones' : metric);
        const id = `${base}-${metric}`;
        return (
          <section
            key={metric}
            aria-labelledby={id}
            data-entity-figure={metric}
            className="bg-surface-raised border-border-subtle rounded-large p-space-5 gap-space-3 flex min-w-0 flex-col border wrap-anywhere"
          >
            <h3 id={id} className="type-label text-text-secondary">
              {label}
            </h3>
            {milestones ? (
              <>
                <p className="type-title-lg">
                  {t('milestonesValue', {
                    completed: milestones.completed,
                    total: milestones.total,
                  })}
                </p>
                <p className="type-body-small">{t('stablecoin')}</p>
                <ExcludesShared count={milestones.excludesShared} />
              </>
            ) : (
              <Figure
                metric={label}
                figure={figure as EntityFundsFigure}
                entity={entity}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
