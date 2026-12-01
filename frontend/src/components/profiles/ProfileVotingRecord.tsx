'use client';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { profileTabPath } from '@/lib/profileTabs';
import { availableParticipation } from '@/lib/profileParticipation';
import { ProfileParticipation } from '@/components/atoms/ProfileParticipation';
import { focusRing } from '@/components/ui/classes';
import type { DRepParticipation } from '../../../types/profile-api';

export function ProfileVotingRecord({
  drepId,
  data,
  loading = false,
  failed = false,
}: {
  drepId: string;
  data?: DRepParticipation;
  loading?: boolean;
  failed?: boolean;
}) {
  const t = useTranslations('profilePublic');
  const locale = useLocale();
  const format = new Intl.NumberFormat(locale);
  return (
    <section className="bg-surface-raised border-border-subtle tablet:p-6 min-w-0 rounded-xl border p-5 wrap-anywhere">
      <h3 className="type-title-md mb-4">{t('votingRecord')}</h3>
      {availableParticipation(data) && !loading && !failed ? (
        <>
          <p>
            {t('votingRecordSummary', {
              voted: format.format(data.participation),
              total: format.format(data.total_actions),
            })}
          </p>
          <p className="type-caption text-text-secondary mt-1">{t('window')}</p>
          <dl className="my-4 flex flex-col gap-2">
            <div className="flex justify-between gap-3">
              <dt>{t('voted')}</dt>
              <dd>{format.format(data.participation)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>{t('didNotVote')}</dt>
              <dd>{format.format(data.non_participation)}</dd>
            </div>
          </dl>
        </>
      ) : (
        <ProfileParticipation data={data} loading={loading} failed={failed} />
      )}
      <Link
        className={`text-action-primary mt-4 inline-block rounded underline ${focusRing}`}
        href={profileTabPath(drepId, 'votes')}
      >
        {t('seeVotes')}
      </Link>
    </section>
  );
}
