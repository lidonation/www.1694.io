'use client';
import { useLocale, useTranslations } from 'next-intl';
import { availableParticipation } from '@/lib/profileParticipation';
import { RateBar } from './RateBar';
import type { DRepParticipation } from '../../../types/profile-api';

export type ParticipationState = {
  data?: DRepParticipation;
  loading?: boolean;
  failed?: boolean;
};

const unavailableReasons = {
  no_closed_actions: 'noClosed',
  registration_unavailable: 'registrationUnavailable',
  unknown_drep: 'unknownDRep',
} as const;

/**
 * A DRep's participation since registration, in every state it can be in. The
 * only place the site draws this figure: pass the query state, never format the
 * rate elsewhere. `scorecard` words the counts as a sentence and lets the bar
 * fill its card.
 */
export function ProfileParticipation({
  data,
  loading = false,
  failed = false,
  automatic = false,
  variant = 'figure',
}: ParticipationState & {
  automatic?: boolean;
  variant?: 'figure' | 'scorecard';
}) {
  const t = useTranslations('profilePublic'),
    states = useTranslations('profileStates'),
    scorecardText = useTranslations('profileScorecard');
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  if (automatic || data?.reason === 'automatic_option')
    return <p>{t('automaticParticipation')}</p>;
  if (loading) return <p>{t('loadingParticipation')}</p>;
  if (failed) return <p>{t('failedParticipation')}</p>;
  if (data?.reason === 'history_unverified')
    return (
      <div className="gap-space-1 flex min-w-0 flex-col">
        <p className="type-title-sm">{t('checkingHistory')}</p>
        <p className="type-caption text-text-secondary">
          {t('historyUnverified')}
        </p>
      </div>
    );
  const reason =
    typeof data?.reason === 'string' &&
    Object.hasOwn(unavailableReasons, data.reason)
      ? unavailableReasons[data.reason as keyof typeof unavailableReasons]
      : null;
  if (!availableParticipation(data))
    return (
      <p>
        {t('participationUnavailable', { state: states('notAvailable') })}
        {reason ? ` ${t(reason)}` : ''}
      </p>
    );
  const scorecard = variant === 'scorecard';
  const counts = {
    voted: number.format(data.participation),
    total: number.format(data.total_actions),
  };
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      {!scorecard && (
        <p className="type-caption text-text-secondary">{t('window')}</p>
      )}
      <p className="type-title-sm">
        {new Intl.NumberFormat(locale, {
          style: 'percent',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(data.rate / 100)}
      </p>
      <p className="type-caption">
        {scorecard
          ? scorecardText('participationCount', counts)
          : t('actions', counts)}
      </p>
      {!scorecard && data.window.registration_epoch !== null && (
        <p className="type-caption text-text-secondary">
          {t('registeredEpoch', {
            epoch: number.format(data.window.registration_epoch),
          })}
        </p>
      )}
      <RateBar
        value={data.participation}
        max={data.total_actions}
        className={scorecard ? '' : 'max-w-[12.5rem]'}
      />
    </div>
  );
}
