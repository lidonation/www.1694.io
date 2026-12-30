'use client';

import { memo } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { useFormatter, useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { Badge, type BadgeProps } from '@/components/ui/Badge';
import { cx, focusRing } from '@/components/ui/classes';
import { Link } from '@/components/ui/Link';
import type {
  AwardSource,
  AwardWork,
  LinkedAward,
  WorkAward,
} from '@/lib/entityBodyOfWork';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { proposalPath } from '@/lib/proposalDetail';
import { useEntityDate } from '../useEntityDate';
import { useSourceName } from './useSourceName';

const useWorkTranslations = () => useTranslations('entityBodyOfWork');
const shownAwards = 2;

const badges: Record<WorkAward['status'], BadgeProps['kind']> = {
  enacted: 'success',
  paid: 'success',
  complete: 'success',
  completed: 'success',
  'in-progress': 'info',
  open: 'info',
  awarded: 'info',
  closed: 'neutral',
  unknown: 'neutral',
  'not-started': 'neutral',
  'did-not-finish': 'warning',
};

function AwardTitle({ award }: { award: WorkAward }) {
  const t = useWorkTranslations();
  const { record, title } = award;
  // A proposal without a title is in no round's list, so it has no page.
  if (record.kind === 'proposal' && title === null)
    return <span translate="no">{record.id}</span>;
  const name =
    title === null ? (
      t('award.noTitle')
    ) : (
      <span translate="no" lang="und">
        {title}
      </span>
    );
  if (record.kind === 'catalyst-proposal')
    return (
      <Link href={record.url} external>
        {name}
      </Link>
    );
  return (
    <Link
      href={
        record.kind === 'proposal'
          ? proposalPath(record.id)
          : `${governanceActionPath}/${encodeURIComponent(record.id)}`
      }
    >
      {name}
    </Link>
  );
}

function AwardAmount({ award }: { award: WorkAward }) {
  const t = useWorkTranslations();
  const { amount, awarded, reached } = award;
  return (
    <>
      <span>
        {amount.availability === 'published'
          ? t.rich(
              `amount.${amount.meaning}`,
              moneyValues({
                amount: { value: amount.value, currency: amount.currency },
              }),
            )
          : t('amount.notPublished')}
      </span>
      {awarded && (
        <span>
          {t.rich(
            'amount.awarded',
            moneyValues({
              amount: { value: awarded.value, currency: awarded.currency },
            }),
          )}
        </span>
      )}
      {reached?.map(({ currency, value }) => (
        <span key={currency}>
          {t.rich(
            'amount.reached',
            moneyValues({ amount: { value, currency } }),
          )}
        </span>
      ))}
    </>
  );
}

function Award({
  linked: { link, organisation, source, award },
  here,
  workOf,
}: {
  linked: LinkedAward;
  /** The work this is listed under. Absent for an award without work. */
  here?: string;
  workOf: (award: WorkAward) => AwardWork[];
}) {
  const t = useWorkTranslations();
  const format = useFormatter();
  const sourceName = useSourceName();
  const date = useEntityDate();
  const others =
    award && here && !organisation
      ? workOf(award).filter(({ name }) => name !== here)
      : [];
  return (
    <li
      data-work-award={source}
      className="gap-space-1 flex min-w-0 flex-col items-start"
    >
      <p className="type-caption text-text-secondary">
        <span className="text-text-primary font-semibold">
          {sourceName(source)}
        </span>
        {award?.round && (
          <span translate="no" lang="und">
            {` · ${award.round.label}`}
          </span>
        )}
        {award?.date && ` · ${date(award.date)}`}
      </p>
      {award ? (
        <>
          <AwardTitle award={award} />
          <p className="type-caption gap-x-space-3 gap-y-space-1 flex flex-wrap items-center">
            <Badge kind={badges[award.status]}>
              {t(`status.${award.status}`)}
            </Badge>
            <AwardAmount award={award} />
          </p>
          {award.shared && (
            <p className="type-caption text-text-secondary">
              {t('award.shared')}
            </p>
          )}
        </>
      ) : (
        <p className="type-body-small">{t('award.unread')}</p>
      )}
      {here && link === 'suggested' && (
        <p className="type-caption text-text-secondary">
          {t('award.suggested')}
        </p>
      )}
      {here && organisation && (
        <p className="type-caption text-text-secondary">
          {t.rich('award.organisation', {
            organisation: () => <bdi translate="no">{organisation}</bdi>,
          })}
        </p>
      )}
      {others.length > 0 && (
        <p className="type-caption text-text-secondary">
          {t('award.also', {
            work: format.list(
              others.map(({ name, app }) =>
                app ? t('award.app', { name }) : name,
              ),
            ),
          })}
        </p>
      )}
    </li>
  );
}

/** Two awards, then the rest on request. Awards of the chosen source come first. */
export const WorkAwards = memo(function WorkAwards({
  awards,
  here,
  source,
  workOf,
}: {
  awards: readonly LinkedAward[];
  here?: string;
  source?: AwardSource;
  workOf: (award: WorkAward) => AwardWork[];
}) {
  const t = useWorkTranslations();
  if (!awards.length)
    return (
      <p className="type-body-small text-text-secondary">{t('award.none')}</p>
    );
  const chosen = (award: LinkedAward) => Number(award.source === source);
  const ordered = source
    ? awards.toSorted((a, b) => chosen(b) - chosen(a))
    : awards;
  const list = (items: readonly LinkedAward[]) => (
    <ul className="gap-space-4 flex min-w-0 flex-col">
      {items.map((linked, index) => (
        <Award
          key={linked.award ? `${linked.source} ${linked.award.id}` : index}
          linked={linked}
          here={here}
          workOf={workOf}
        />
      ))}
    </ul>
  );
  const more = ordered.slice(shownAwards);
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      {list(ordered.slice(0, shownAwards))}
      {more.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger
            className={cx(
              'type-label text-action-primary min-h-11 text-start underline',
              focusRing,
            )}
          >
            {t('award.more', { count: more.length })}
            {here && <span className="sr-only">{`: ${here}`}</span>}
          </CollapsibleTrigger>
          <CollapsiblePanel>{list(more)}</CollapsiblePanel>
        </Collapsible>
      )}
    </div>
  );
});
