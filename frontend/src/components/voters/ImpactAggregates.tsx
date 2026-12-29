'use client';
import { useId, useRef, type ReactNode } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { InfoBubble } from '@/components/ui/InfoBubble';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import {
  IMPACT_ACTION_TYPES,
  type ImpactAggregates,
} from '../../../types/voter-impact';

export const impactCard =
  'bg-surface-raised border-border-subtle rounded-large min-w-0 border p-space-5 wrap-anywhere';
const parts = ['yes', 'no', 'abstain', 'noVote'] as const;
const fills = [
  'bg-status-success',
  'bg-status-danger',
  'bg-text-secondary',
  'bg-border-control',
];
const strokes = [
  'stroke-status-success',
  'stroke-status-danger',
  'stroke-text-secondary',
];

export function ImpactTypeCard({
  totals,
  busy,
}: {
  totals: ImpactAggregates['byType'];
  busy?: boolean;
}) {
  const t = useTranslations('impact');
  const labels = useTranslations('governanceReference');
  const format = useFormatter();
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      aria-busy={busy || undefined}
      className={`${impactCard} impact-types`}
    >
      <h3 id={id} className="type-title-sm mb-space-3">
        {t('types')}
      </h3>
      {busy ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <>
          <p className="type-caption text-text-secondary mb-space-4">
            {t('totalsDefinition')}
          </p>
          {totals === null ? (
            <p className="type-body-small text-text-secondary">
              {t('unavailable')}
            </p>
          ) : (
            <div role="table" aria-labelledby={id}>
              <div role="row" className="sr-only">
                <span role="columnheader">{t('actionType')}</span>
                <span role="columnheader">{t('votes')}</span>
                <span role="columnheader">{t('actions')}</span>
              </div>
              {IMPACT_ACTION_TYPES.map((type) => {
                const row = totals.find((item) => item.type === type);
                if (!row) return null;
                return (
                  <div
                    key={type}
                    role="row"
                    className="impact-type-row border-border-subtle py-space-3 border-t"
                  >
                    <span role="rowheader" className="type-label">
                      {labels(`type.${type}`)}
                    </span>
                    <div role="cell" className="min-w-0">
                      <div
                        aria-hidden="true"
                        className="bg-surface-sunken mb-space-2 rounded-pill flex h-2 overflow-hidden"
                      >
                        {parts.map(
                          (part, index) =>
                            row[part] > 0 && (
                              <span
                                key={part}
                                className={fills[index]}
                                style={{ flex: row[part] }}
                              />
                            ),
                        )}
                      </div>
                      <dl className="type-caption gap-x-space-4 gap-y-space-1 flex flex-wrap">
                        {parts.map((part, index) => (
                          <div
                            key={part}
                            className="gap-space-1 inline-flex items-center"
                          >
                            <span
                              aria-hidden="true"
                              className={`size-2 ${fills[index]}`}
                            />
                            <dt>{t(part)}:</dt>
                            <dd>{format.number(row[part])}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                    <span
                      role="cell"
                      className="type-caption text-text-secondary"
                    >
                      {t('actionCount', { count: row.total })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function ImpactTreasuryCard({
  totals,
  busy,
}: {
  totals: ImpactAggregates['treasury'];
  busy?: boolean;
}) {
  const t = useTranslations('impact');
  const locale = useLocale();
  const card = useRef<HTMLElement>(null);
  const id = useId();
  const keys = ['yes', 'no', 'abstainedOrNoVote'] as const;
  const amount = totals ? BigInt(totals.total.lovelace) : BigInt(0);
  const share = (value: string) =>
    amount > BigInt(0)
      ? Number(
          (BigInt(value) * BigInt(20000) + amount) / (amount * BigInt(2)),
        ) / 100
      : 0;
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 2,
  });
  let content: ReactNode;
  if (busy) content = <Skeleton className="h-48 w-full" />;
  else if (totals === null)
    content = (
      <p className="type-body-small text-text-secondary">{t('unavailable')}</p>
    );
  else if (totals.total.count === 0)
    content = (
      <p className="type-body-small text-text-secondary">
        {t('treasuryEmpty')}
      </p>
    );
  else
    content = (
      <>
        {amount > BigInt(0) && (
          <div
            className="mb-space-4 relative mx-auto size-36"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 100 100"
              aria-hidden="true"
              focusable="false"
              className="size-full -rotate-90"
            >
              {keys.map((key, index) => (
                <circle
                  key={key}
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  strokeWidth="10"
                  pathLength="100"
                  strokeDasharray={`${share(totals[key].lovelace)} ${100 - share(totals[key].lovelace)}`}
                  strokeDashoffset={
                    -keys
                      .slice(0, index)
                      .reduce((sum, k) => sum + share(totals[k].lovelace), 0)
                  }
                  className={strokes[index]}
                />
              ))}
            </svg>
            <span className="type-caption absolute inset-6 flex items-center justify-center text-center">
              <Money
                lovelace={totals.total.lovelace}
                context="headline"
                tooltip={false}
              />
            </span>
          </div>
        )}
        <dl className="gap-space-4 flex flex-col">
          <div>
            <dt className="type-label">{t('totalPassed')}</dt>
            <dd>
              <Money lovelace={totals.total.lovelace} />
            </dd>
          </div>
          {keys.map((key) => (
            <div key={key}>
              <dt className="type-label">{t(`treasuryParts.${key}`)}</dt>
              <dd>
                <Money lovelace={totals[key].lovelace} />
              </dd>
              <dd className="type-caption text-text-secondary">
                {t('withdrawals', { count: totals[key].count })} ·{' '}
                {percent.format(share(totals[key].lovelace) / 100)}
              </dd>
            </div>
          ))}
        </dl>
      </>
    );
  return (
    <section
      ref={card}
      aria-labelledby={id}
      aria-busy={busy || undefined}
      className={impactCard}
    >
      <div className="mb-space-4 gap-space-3 flex items-end justify-between">
        <h3 id={id} className="type-title-sm">
          {t('treasury')}
        </h3>
        {!busy && (
          <InfoBubble
            cardRef={card}
            label={t('aboutTreasury')}
            title={t('amountMeaning')}
          >{`${t('treasuryDefinition')} ${t('treasuryExplanation')} ${t('totalsDefinition')}`}</InfoBubble>
        )}
      </div>
      {content}
    </section>
  );
}
