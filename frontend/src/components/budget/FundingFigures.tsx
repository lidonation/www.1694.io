'use client';

import { useTranslations } from 'next-intl';
import { Money, type MoneyProps } from '@/components/formatting/Money';
import { cx } from '@/components/ui/classes';
import { mobileDestinations } from '@/components/layout/mobile-menu.types';
import { Link } from '@/components/ui/Link';
import type { MissingAvailability } from '@/lib/missingFigure';
import { FigureStub } from './FigureStub';
import { missingFigureState } from './figureValues';
import { NotAvailable } from './TreasuryTracking';
import { useFigureTranslations } from './useFigureTranslations';

const metrics = ['requested', 'awarded', 'distributed'] as const;

/** An amount, or why there is none: a missing amount is never shown as zero. */
export type FundingFigure =
  | MoneyProps
  | {
      missing:
        | 'not-published'
        | 'not-imported'
        | 'not-awarded'
        | 'not-applicable'
        | 'not-decided'
        | 'not-available';
    };

/** The API's own words for an amount it may not have. */
export function fundingFigure(
  figure:
    | { value: number; currency?: string }
    | { availability: MissingAvailability }
    | undefined,
): FundingFigure {
  if (figure && 'value' in figure)
    return { value: figure.value, currency: figure.currency };
  return {
    missing: missingFigureState(
      figure && 'availability' in figure ? figure.availability : 'not imported',
    ),
  };
}

/** What was asked for, what was granted and what has been paid out. */
export function FundingFigures({
  variant = 'figure',
  publishLink = false,
  ...figures
}: Record<(typeof metrics)[number], FundingFigure> & {
  variant?: MoneyProps['variant'];
  /** Offers the entity a way to publish an amount that nobody has published. */
  publishLink?: boolean;
}) {
  const t = useTranslations('fundingFigures');
  const figureCopy = useFigureTranslations();
  const unpublished = metrics.some((metric) => {
    const figure = figures[metric];
    return 'missing' in figure && figure.missing === 'not-published';
  });
  return (
    <>
      <dl
        data-funding-figures
        className={cx(
          'gap-x-space-6 gap-y-space-3 flex min-w-0 flex-wrap',
          variant === 'inline' && 'type-body-small',
        )}
      >
        {metrics.map((metric) => {
          const figure = figures[metric];
          let value = null;
          if (!('missing' in figure))
            value = <Money context="signing" {...figure} variant={variant} />;
          else if (figure.missing === 'not-decided')
            value = (
              <span className="type-body-small text-text-secondary">
                {t('notDecided')}
              </span>
            );
          else if (figure.missing === 'not-available') value = <NotAvailable />;
          else
            value = (
              <FigureStub metric={t(metric)} state={figure.missing} badgeOnly />
            );
          return (
            <div key={metric} className="gap-space-1 flex min-w-0 flex-col">
              <dt className="type-caption text-text-secondary">{t(metric)}</dt>
              <dd className="min-w-0">{value}</dd>
            </div>
          );
        })}
      </dl>
      {publishLink && unpublished && (
        <Link href={mobileDestinations.entities}>
          {figureCopy('linkWallet')}
        </Link>
      )}
    </>
  );
}
