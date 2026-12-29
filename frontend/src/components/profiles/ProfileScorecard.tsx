'use client';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { profileTabPath } from '@/lib/profileTabs';
import {
  ProfileParticipation,
  type ParticipationState,
} from '@/components/atoms/ProfileParticipation';
import { RateBar } from '@/components/atoms/RateBar';
import { focusRing } from '@/components/ui/classes';
import type { RationaleRateState } from '../../../types/drep-scorecard';

function Score({
  value,
  total,
  locale,
}: {
  value: number;
  total: number;
  locale: string;
}) {
  if (!total) return null;
  return (
    <>
      <span className="type-title-sm">
        {new Intl.NumberFormat(locale, { style: 'percent' }).format(
          value / total,
        )}
      </span>
      <RateBar value={value} max={total} />
    </>
  );
}

const rationaleStatus = {
  loading: 'loading',
  unavailable: 'failed',
  ready: null,
} as const satisfies Record<
  RationaleRateState['kind'],
  'loading' | 'failed' | null
>;

export function ProfileScorecard({
  drepId,
  automatic = false,
  participation,
  rationale = { kind: 'unavailable' },
}: {
  drepId: string;
  automatic?: boolean;
  participation?: ParticipationState;
  rationale?: RationaleRateState;
}) {
  const t = useTranslations('profileScorecard');
  const publicText = useTranslations('profilePublic');
  const locale = useLocale();
  const format = new Intl.NumberFormat(locale);
  const status = rationaleStatus[rationale.kind];
  return (
    <section className="bg-surface-raised border-border-subtle tablet:p-space-5 p-space-5 rounded-large min-w-0 border wrap-anywhere">
      <h3 className="type-title-md mb-space-4">{t('title')}</h3>
      {automatic ? (
        <p>{t('automatic')}</p>
      ) : (
        <>
          <dl className="gap-space-4 flex flex-col">
            <div>
              <dt className="type-title-sm">{publicText('participation')}</dt>
              <dd className="mt-space-1">
                <ProfileParticipation {...participation} variant="scorecard" />
              </dd>
            </div>
            <div>
              <dt className="type-title-sm">{t('rationale')}</dt>
              <dd className="type-caption mt-space-1 gap-space-1 flex flex-col">
                <span
                  aria-live="polite"
                  role="status"
                  className={rationale.kind === 'ready' ? 'sr-only' : undefined}
                >
                  {status && t(status)}
                </span>
                {rationale.kind === 'ready' && (
                  <>
                    <Score
                      value={rationale.data.verified}
                      total={rationale.data.votes}
                      locale={locale}
                    />
                    <span>
                      {rationale.data.votes
                        ? t('rationaleCount', {
                            verified: format.format(rationale.data.verified),
                            total: format.format(rationale.data.votes),
                          })
                        : t('noVotes')}
                    </span>
                    <span className="text-text-secondary">
                      {t('epoch', {
                        epoch: format.format(rationale.data.snapshotEpoch),
                      })}
                    </span>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt className="type-title-sm">{t('alignment')}</dt>
              <dd className="type-caption mt-space-1">
                {t('alignmentUnavailable')}
              </dd>
            </div>
          </dl>
          <Link
            className={`text-action-primary mt-space-4 rounded-small inline-block underline ${focusRing}`}
            href={profileTabPath(drepId, 'votes')}
          >
            {publicText('seeVotes')}
          </Link>
        </>
      )}
    </section>
  );
}
