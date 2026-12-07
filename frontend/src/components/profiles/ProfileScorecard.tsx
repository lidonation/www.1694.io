'use client';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { profileTabPath } from '@/lib/profileTabs';
import { availableParticipation } from '@/lib/profileParticipation';
import { ProfileParticipation } from '@/components/atoms/ProfileParticipation';
import { focusRing } from '@/components/ui/classes';
import type { DRepParticipation } from '../../../types/profile-api';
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
      <progress
        className="bg-border-subtle rounded-pill [&::-moz-progress-bar]:bg-action-primary [&::-webkit-progress-bar]:bg-border-subtle [&::-webkit-progress-value]:bg-action-primary h-2 w-full appearance-none overflow-clip"
        value={value}
        max={total}
        aria-hidden="true"
      />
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
  participationLoading = false,
  participationFailed = false,
  rationale = { kind: 'unavailable' },
}: {
  drepId: string;
  automatic?: boolean;
  participation?: DRepParticipation;
  participationLoading?: boolean;
  participationFailed?: boolean;
  rationale?: RationaleRateState;
}) {
  const t = useTranslations('profileScorecard');
  const publicText = useTranslations('profilePublic');
  const locale = useLocale();
  const format = new Intl.NumberFormat(locale);
  const status = rationaleStatus[rationale.kind];
  return (
    <section className="bg-surface-raised border-border-subtle tablet:p-6 min-w-0 rounded-xl border p-5 wrap-anywhere">
      <h3 className="type-title-md mb-4">{t('title')}</h3>
      {automatic ? (
        <p>{t('automatic')}</p>
      ) : (
        <>
          <dl className="flex flex-col gap-4">
            <div>
              <dt className="type-title-sm">{publicText('participation')}</dt>
              <dd className="mt-1 flex flex-col gap-1">
                {!participationLoading &&
                !participationFailed &&
                availableParticipation(participation) ? (
                  <>
                    <Score
                      value={participation.participation}
                      total={participation.total_actions}
                      locale={locale}
                    />
                    <span className="type-caption">
                      {t('participationCount', {
                        voted: format.format(participation.participation),
                        total: format.format(participation.total_actions),
                      })}
                    </span>
                  </>
                ) : (
                  <ProfileParticipation
                    loading={participationLoading}
                    failed={participationFailed}
                    data={participation}
                  />
                )}
              </dd>
            </div>
            <div>
              <dt className="type-title-sm">{t('rationale')}</dt>
              <dd className="type-caption mt-1 flex flex-col gap-1">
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
              <dd className="type-caption mt-1">{t('alignmentUnavailable')}</dd>
            </div>
          </dl>
          <Link
            className={`text-action-primary mt-4 inline-block rounded underline ${focusRing}`}
            href={profileTabPath(drepId, 'votes')}
          >
            {publicText('seeVotes')}
          </Link>
        </>
      )}
    </section>
  );
}
