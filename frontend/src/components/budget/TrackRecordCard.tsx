'use client';
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { headerDestinations } from '@/components/layout/header.types';
import { AdaAmount } from '@/components/formatting/Values';
import { Link } from '@/components/ui/Link';
import type { TrackRecord } from '@/lib/grantRecord';

export function TrackRecordCard({ trackRecord }: { trackRecord: TrackRecord }) {
  const t = useTranslations('grants');
  const titleId = useId();
  const title = t(
    trackRecord.basis === 'committee' ? 'previousRound' : 'trackRecord',
  );
  return (
    <section
      aria-labelledby={titleId}
      className="border-border-subtle bg-surface-raised rounded-medium p-space-5 gap-space-3 flex flex-col border"
    >
      <h2 id={titleId} className="type-title-md">
        {title}
      </h2>
      <p>
        {t('grantCount', { count: trackRecord.grants })}
        {trackRecord.awarded.availability === 'measured' && (
          <>
            {' · '}
            <AdaAmount value={trackRecord.awarded.value} />
          </>
        )}
      </p>
      {trackRecord.unpublishedAmounts > 0 && (
        <p className="type-body-small text-text-secondary">
          {t('unpublishedAmounts', { count: trackRecord.unpublishedAmounts })}
        </p>
      )}
      <p>{t('milestonesDelivered', trackRecord.milestones)}</p>
      {trackRecord.items && trackRecord.items.length > 0 && (
        <ul className="space-y-space-2">
          {trackRecord.items.map((item) => (
            <li key={item.id}>
              <Link
                href={`${headerDestinations.offChain}/${encodeURIComponent(item.id)}?${new URLSearchParams({ group: trackRecord.rounds.find((r) => r.cycle === item.cycle)?.group ?? 'intersect', cycle: item.cycle })}`}
              >
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ul className="gap-space-3 flex flex-wrap">
        {trackRecord.rounds.map((round) => (
          <li key={round.cycle}>
            <Link
              href={`${headerDestinations.offChain}?${new URLSearchParams({ group: round.group, cycle: round.cycle })}`}
              arrow
            >
              {round.label}
            </Link>
          </li>
        ))}
      </ul>
      <p className="type-body-small text-text-secondary">
        {t('linkEvidence', { evidence: trackRecord.evidence })}
      </p>
    </section>
  );
}

export function TrackRecordBadge({
  trackRecord,
}: {
  trackRecord: TrackRecord;
}) {
  const t = useTranslations('grants');
  return (
    <p className="type-body-small text-text-secondary" data-track-record>
      {t('priorGrants', { count: trackRecord.grants })}
      {trackRecord.awarded.availability === 'measured' && (
        <>
          {' · '}
          <AdaAmount value={trackRecord.awarded.value} />
        </>
      )}
    </p>
  );
}
