'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import type { EntityBodyOfWork } from '@/lib/entityBodyOfWork';
import { useEntityDate } from '../useEntityDate';
import { useSourceName } from './useSourceName';
import { WorkSection } from './WorkSection';

/** Every source with the date it was read, or that it was not. */
export function WorkSources({
  sources: { funding, github, usedBy, leaderboard },
}: {
  sources: EntityBodyOfWork['sources'];
}) {
  const t = useTranslations('entityBodyOfWork');
  const date = useEntityDate();
  const sourceName = useSourceName();
  const rows: {
    key: string;
    name: string;
    about: ReactNode;
    readAt?: string;
    missing?: string;
    outOfDate?: boolean;
    notes?: string[];
  }[] = funding.map((source) => ({
    key: source.source,
    name: sourceName(source.source),
    about: t(`sources.about.${source.source}`),
    ...(source.availability === 'read'
      ? source
      : { missing: t('from.unavailable') }),
  }));
  if (github)
    rows.push({
      key: 'github',
      name: 'GitHub',
      about: t('from.github'),
      ...(github.availability === 'read'
        ? github
        : { missing: t('from.notRead') }),
      notes:
        github.availability === 'read' && github.repositoriesNotRead
          ? [
              t('from.repositoriesNotRead', {
                count: github.repositoriesNotRead,
              }),
            ]
          : [],
    });
  if (usedBy)
    rows.push({
      key: 'used-by',
      name: t('from.usedBy'),
      // The licence of the data asks for the credit.
      about: t.rich('from.usedByAbout', {
        source: (name) => (
          <Link href="https://ecosyste.ms" external>
            {name}
          </Link>
        ),
        licence: (name) => (
          <Link href="https://creativecommons.org/licenses/by-sa/4.0/" external>
            {name}
          </Link>
        ),
      }),
      ...(usedBy.availability === 'read'
        ? usedBy
        : { missing: t('from.notRead') }),
      notes:
        usedBy.availability === 'read'
          ? [
              ...(usedBy.figuresFrom
                ? [t('from.oldestFigures', { date: date(usedBy.figuresFrom) })]
                : []),
              ...(usedBy.repositoriesNotRead
                ? [
                    t('from.repositoriesNotRead', {
                      count: usedBy.repositoriesNotRead,
                    }),
                  ]
                : []),
            ]
          : [],
    });
  if (leaderboard)
    for (const days of [30, 365] as const) {
      const period = leaderboard[`last${days}Days`];
      rows.push({
        key: `leaderboard-${days}`,
        name: t('from.leaderboard', { days }),
        about: t('from.leaderboardAbout'),
        ...(period.availability === 'read'
          ? period
          : { missing: t('from.notRead') }),
        notes:
          period.availability === 'read'
            ? [
                t('from.generated', {
                  source: period.source,
                  date: date(period.generatedOn),
                }),
              ]
            : [],
      });
    }
  if (!rows.length) return null;
  return (
    <WorkSection name="sources" title={t('from.title')}>
      <dl className="gap-x-space-6 gap-y-space-4 grid w-full grid-cols-1 md:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row.key}
            data-work-source={row.key}
            className="gap-space-1 flex min-w-0 flex-col"
          >
            <dt className="type-label">{row.name}</dt>
            <dd className="type-body-small text-text-secondary">{row.about}</dd>
            <dd className="type-body-small">
              {row.readAt
                ? t('from.read', { date: date(row.readAt) })
                : row.missing}
            </dd>
            {row.outOfDate && (
              <dd className="type-body-small">{t('from.outOfDate')}</dd>
            )}
            {row.notes?.map((note) => (
              <dd key={note} className="type-body-small text-text-secondary">
                {note}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </WorkSection>
  );
}
