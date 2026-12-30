'use client';

import { Toggle } from '@ui-sdk/react/toggle';
import { useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { cx, focusRing } from '@/components/ui/classes';
import type { AwardSource, FundingSource } from '@/lib/entityBodyOfWork';
import { useSourceName } from './useSourceName';
import { WorkSection } from './WorkSection';

const card =
  'border-border-subtle rounded-medium bg-surface-raised p-space-4 gap-space-2 flex h-full w-full min-w-0 flex-col items-start border text-start';

function Totals({
  source,
}: {
  source: Extract<FundingSource, { availability: 'read' }>;
}) {
  const t = useTranslations('entityBodyOfWork');
  return (
    <>
      {source.totals.map(({ meaning, currency, value }) => (
        <span key={`${meaning} ${currency}`} className="type-body">
          {t.rich(
            `amount.${meaning}`,
            moneyValues({ amount: { value, currency } }),
          )}
        </span>
      ))}
      <span className="type-caption text-text-secondary">
        {t('cards.awards', { count: source.awards })}
      </span>
      {source.notPublished > 0 && (
        <span className="type-caption text-text-secondary">
          {source.notPublished === source.awards
            ? t('amount.notPublished')
            : t('cards.notPublished', { count: source.notPublished })}
        </span>
      )}
      {source.shared > 0 && (
        <span className="type-caption text-text-secondary">
          {t('cards.shared', { count: source.shared })}
        </span>
      )}
    </>
  );
}

/** One card for each source, with its own total. Nothing is added across them. */
export function FundingSourceCards({
  sources,
  selected,
  onSelect,
}: {
  sources: readonly FundingSource[];
  selected?: AwardSource;
  onSelect: (source?: AwardSource) => void;
}) {
  const t = useTranslations('entityBodyOfWork');
  const sourceName = useSourceName();
  if (!sources.length) return null;
  return (
    <WorkSection name="funding" title={t('cards.title')}>
      <p className="type-body-small text-text-secondary">{t('cards.lead')}</p>
      <ul className="gap-space-3 grid w-full grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
        {sources.map((source) => {
          const name = (
            <span className="type-label">{sourceName(source.source)}</span>
          );
          const about = (
            <span className="type-caption text-text-secondary">
              {t(`sources.about.${source.source}`)}
            </span>
          );
          return (
            <li key={source.source} data-funding-source={source.source}>
              {source.availability === 'read' ? (
                <Toggle
                  pressed={selected === source.source}
                  onPressedChange={(pressed) =>
                    onSelect(pressed ? source.source : undefined)
                  }
                  className={cx(
                    card,
                    'ui-hover:bg-surface-sunken data-pressed:border-action-primary data-pressed:ring-action-primary cursor-pointer data-pressed:ring-2 data-pressed:ring-inset',
                    focusRing,
                  )}
                >
                  {name}
                  {about}
                  <Totals source={source} />
                </Toggle>
              ) : (
                <div className={card}>
                  {name}
                  {about}
                  <span className="type-body-small">{t('cards.unread')}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </WorkSection>
  );
}
