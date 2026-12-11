'use client';
import { useLocale, useTranslations } from 'next-intl';
import { availableParticipation } from '@/lib/profileParticipation';
import type { DRepParticipation } from '../../../types/profile-api';

export function ProfileParticipation({
  data,
  loading,
  failed = false,
  automatic = false,
}: {
  data?: DRepParticipation;
  loading: boolean;
  failed?: boolean;
  automatic?: boolean;
}) {
  const t = useTranslations('profilePublic'),
    states = useTranslations('profileStates');
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  if (automatic || data?.reason === 'automatic_option')
    return <p>{t('automaticParticipation')}</p>;
  if (loading) return <p>{t('loadingParticipation')}</p>;
  if (failed) return <p>{t('failedParticipation')}</p>;
  const reasons = {
    no_closed_actions: 'noClosed',
    history_unverified: 'historyUnverified',
    registration_unavailable: 'registrationUnavailable',
    unknown_drep: 'unknownDRep',
  } as const;
  const reason =
    typeof data?.reason === 'string' && Object.hasOwn(reasons, data.reason)
      ? reasons[data.reason as keyof typeof reasons]
      : null;
  if (!availableParticipation(data))
    return (
      <p>
        {t('participationUnavailable', { state: states('notAvailable') })}
        {reason ? ` ${t(reason)}` : ''}
      </p>
    );
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="type-caption text-text-secondary">{t('window')}</p>
      <p className="type-title-sm">
        {new Intl.NumberFormat(locale, {
          style: 'percent',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(data.rate / 100)}
      </p>
      <p className="type-caption">
        {t('actions', {
          voted: number.format(data.participation),
          total: number.format(data.total_actions),
        })}
      </p>
      {data.window.registration_epoch !== null && (
        <p className="type-caption text-text-secondary">
          {t('registeredEpoch', {
            epoch: number.format(data.window.registration_epoch),
          })}
        </p>
      )}
      <progress
        className="bg-border-subtle rounded-pill [&::-moz-progress-bar]:bg-action-primary [&::-webkit-progress-bar]:bg-border-subtle [&::-webkit-progress-value]:bg-action-primary h-2 w-full max-w-[12.5rem] appearance-none overflow-clip"
        value={data.participation}
        max={data.total_actions}
        aria-hidden="true"
      />
    </div>
  );
}
