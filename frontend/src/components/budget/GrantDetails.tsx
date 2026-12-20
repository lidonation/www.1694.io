'use client';
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { DateValue } from '@/components/formatting/Values';
import { milestoneProgress, type Grant } from '@/lib/grantRecord';
import { grantStateKind } from './grantState';

export function GrantStatus({ grant }: { grant: Grant }) {
  const t = useTranslations('grants');
  const progress = milestoneProgress(grant);
  return (
    <div className="gap-space-3 flex flex-col">
      <h2 className="type-title-md">{t('statusTitle')}</h2>
      <div>
        <Badge kind={grantStateKind(grant.status.state)}>
          {grant.status.text}
        </Badge>
      </div>
      <p className="type-body">
        {progress.total
          ? t('milestonesDelivered', progress)
          : t('noMilestones')}
      </p>
      <p className="type-body-small text-text-secondary">
        {t('committee', { committee: grant.committee })}
      </p>
    </div>
  );
}

export function GrantDetails({ grant }: { grant: Grant }) {
  const t = useTranslations('grants');
  const milestonesId = useId();
  return (
    <section aria-label={t('detailsTitle')} className="space-y-space-6">
      <div className="space-y-space-2">
        <h2 className="type-title-md">{t('detailsTitle')}</h2>
        <p>{grant.deliverable}</p>
        {grant.scope && grant.scope !== grant.deliverable && (
          <p className="text-text-secondary">{grant.scope}</p>
        )}
      </div>
      <dl className="gap-space-3 grid">
        <div>
          <dt className="type-label text-text-secondary">
            {t('granteeLabel')}
          </dt>
          <dd>
            {grant.grantee}
            {grant.country && <> ({grant.country})</>}
          </dd>
        </div>
        <div>
          <dt className="type-label text-text-secondary">
            {t('programmeLabel')}
          </dt>
          <dd>
            {grant.cohort
              ? t('programmeCohort', {
                  programme: grant.programme,
                  cohort: grant.cohort,
                })
              : grant.programme}
          </dd>
        </div>
        {grant.fundedFrom && (
          <div>
            <dt className="type-label text-text-secondary">
              {t('fundedFrom')}
            </dt>
            <dd>{grant.fundedFrom}</dd>
          </div>
        )}
        {grant.call && (
          <div>
            <dt className="type-label text-text-secondary">{t('call')}</dt>
            <dd>
              <Link external href={grant.call.url}>
                {grant.call.title}
              </Link>
            </dd>
          </div>
        )}
      </dl>
      <div className="space-y-space-3">
        <h3 id={milestonesId} className="type-title-sm">
          {t('milestones')}
        </h3>
        {grant.milestones.length ? (
          <ol aria-labelledby={milestonesId} className="space-y-space-3">
            {grant.milestones.map((m) => (
              <li key={m.id} className="space-y-space-1">
                <p className="gap-space-2 flex flex-wrap items-center">
                  <span className="type-body-strong">{m.label}</span>
                  <Badge
                    kind={m.state === 'delivered' ? 'success' : 'neutral'}
                    outlined
                  >
                    {t(`milestoneState.${m.state}`)}
                  </Badge>
                  {m.date && <DateValue value={m.date} hideEpoch />}
                </p>
                {m.evidence.length > 0 && (
                  <p className="gap-space-3 flex flex-wrap">
                    {m.evidence.map((url, i) => (
                      <Link
                        key={url}
                        external
                        href={url}
                        aria-label={t('evidenceName', {
                          milestone: m.label,
                          n: i + 1,
                        })}
                      >
                        {t('evidence', { n: i + 1 })}
                      </Link>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p>{t('noMilestones')}</p>
        )}
      </div>
      <ul className="gap-space-4 flex flex-wrap">
        {grant.closeOutReport && (
          <li>
            <Link external href={grant.closeOutReport}>
              {t('closeOutReport')}
            </Link>
          </li>
        )}
        {grant.page && (
          <li>
            <Link external href={grant.page}>
              {t('grantPage')}
            </Link>
          </li>
        )}
        {grant.proposal && (
          <li>
            <Link external href={grant.proposal}>
              {t('proposal')}
            </Link>
          </li>
        )}
      </ul>
      <p className="type-body-small text-text-secondary">
        {t('source', { source: grant.source.name })}{' '}
        <DateValue value={grant.source.readAt} hideEpoch />
      </p>
    </section>
  );
}
