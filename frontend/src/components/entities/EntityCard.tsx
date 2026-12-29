'use client';

import { useId } from 'react';
import { useFormatter } from 'next-intl';
import { FigureStub } from '@/components/budget/FigureStub';
import { AssetAmount } from '@/components/budget/TreasuryTracking';
import { CatalystSummaryStrip } from '@/components/catalyst/CatalystSummaryStrip';
import { useAdaFormatter } from '@/components/formatting/Values';
import { Link } from '@/components/ui/Link';
import { entityPath } from '@/lib/entityRoutes';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { AwardedAmounts, AwardsMissing } from './AwardedTotals';
import { EntityStatusBadge } from './EntityStatusBadge';
import { EntityTile } from './EntityTile';
import type { EntityCardFigure, EntityCardProps } from './entity.types';
import { useEntityTranslations } from './useEntityTranslations';

function CardFigure({
  figure,
  missing,
}: {
  figure: EntityCardFigure;
  missing: EntityCardProps['missing'];
}) {
  const t = useEntityTranslations();
  const ada = useAdaFormatter();
  if (figure.kind === 'group')
    return <p className="type-body-small">{t('card.groupFigures')}</p>;
  return (
    <div className="gap-space-1 flex min-w-0 flex-col items-start">
      <p className="type-caption text-text-secondary">
        {t(figure.kind === 'usdm' ? 'card.paidInUsdm' : 'card.awarded')}
      </p>
      {figure.kind === 'totals' && (
        <AwardedAmounts totals={figure.totals} className="type-title-md" />
      )}
      {figure.kind === 'awarded' && (
        <p className="type-title-md">
          {ada(lovelaceAdaValue(figure.lovelace), 'list')}
        </p>
      )}
      {figure.kind === 'usdm' && (
        <p className="type-title-md">
          <AssetAmount asset="USDM" amount={figure.amount} />
        </p>
      )}
      {figure.kind === 'not-attributable' && (
        <FigureStub
          metric={t('card.awarded')}
          state="not-attributable"
          reason={figure.reason}
        />
      )}
      {figure.kind === 'not-published' && (
        <FigureStub
          metric={t('card.awarded')}
          state="not-published"
          badgeOnly
        />
      )}
      <AwardsMissing missing={missing} />
    </div>
  );
}

export function EntityCard({
  entity,
  governanceActions,
  proposals,
  figure,
  missing,
  headingLevel = 2,
  catalyst,
}: EntityCardProps) {
  const t = useEntityTranslations();
  const format = useFormatter();
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  return (
    <article
      aria-labelledby={titleId}
      data-entity-card
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 p-space-5 focus-within:outline-focus-ring relative flex h-full min-w-0 flex-col border wrap-anywhere focus-within:outline-2 focus-within:outline-offset-2"
    >
      <header className="gap-space-3 flex min-w-0 items-start">
        <EntityTile
          name={entity.name}
          logoUrl={entity.logoUrl}
          plate={entity.logoPlate}
        />
        <div className="gap-space-1 flex min-w-0 flex-col">
          <Heading id={titleId} className="type-title-sm line-clamp-2">
            {entity.name}
          </Heading>
          <p className="type-body-small text-text-secondary">
            {t(`kinds.${entity.kind}`)}
          </p>
        </div>
      </header>
      <EntityStatusBadge status={entity.status} />
      <dl className="gap-space-3 border-border-subtle pt-space-4 grid min-w-0 grid-cols-2 border-t">
        <div className="min-w-0">
          <dt className="type-caption text-text-secondary">
            {t('card.governanceActions')}
          </dt>
          <dd className="type-title-sm">{format.number(governanceActions)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="type-caption text-text-secondary">
            {t('card.proposals')}
          </dt>
          <dd className="type-title-sm">{format.number(proposals)}</dd>
        </div>
      </dl>
      {figure && <CardFigure figure={figure} missing={missing} />}
      {catalyst && (
        <CatalystSummaryStrip slug={entity.slug} name={entity.name} />
      )}
      <footer className="mt-auto [&>a]:static! [&>a]:min-h-11 [&>a]:after:absolute [&>a]:after:inset-0">
        <Link
          href={entityPath(entity.slug)}
          aria-label={t('card.viewProfileName', { name: entity.name })}
          arrow
        >
          {t('card.viewProfile')}
        </Link>
      </footer>
    </article>
  );
}
