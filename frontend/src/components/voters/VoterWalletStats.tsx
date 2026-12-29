'use client';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import { useTranslations } from 'next-intl';
import type { VoterData } from '../../../types/api';
import { isNeverDelegated } from './voterPresentation';

export default function VoterWalletStats({
  voterData,
}: {
  voterData: VoterData;
}) {
  const t = useTranslations('voter');
  const current = voterData.delegationHistory.find((row) => row.is_current);
  const epoch = current?.delegation_epoch;
  const knownEpoch =
    epoch !== undefined && Number.isInteger(epoch) && epoch >= 0;
  const date = current?.timestamp;
  const never = isNeverDelegated(voterData);
  const amount = voterData.total_stake;
  let stakeValue = <>{t('unavailable')}</>;
  let sinceValue = <>{t('unavailable')}</>;
  if (typeof amount === 'number' && Number.isFinite(amount)) {
    stakeValue = <Money value={amount} context="headline" />;
  }
  if (never) sinceValue = <>—</>;
  else if (voterData.current_delegation.source === 'not_applicable')
    sinceValue = <>{t('notApplicable')}</>;
  else if (knownEpoch) sinceValue = <>{t('epoch', { epoch: epoch! })}</>;
  return (
    <dl
      className="gap-space-5 grid grid-cols-1 sm:grid-cols-2"
      aria-label={t('figures')}
    >
      <div className="min-w-0">
        <dt className="type-body-small text-text-secondary">
          {t('liveStake')}
        </dt>
        <dd className="type-mono-large text-text-primary mt-space-1 wrap-anywhere">
          {stakeValue}
        </dd>
      </div>
      <div className="min-w-0">
        <dt className="type-body-small text-text-secondary">{t('since')}</dt>
        <dd className="type-mono-large text-text-primary mt-space-1">
          {sinceValue}
        </dd>
        {!never && voterData.current_delegation.source !== 'not_applicable' && (
          <dd className="type-caption text-text-secondary mt-space-1 space-y-space-1">
            {date && knownEpoch ? (
              <p>
                <DateValue value={date} epoch={epoch} />
              </p>
            ) : null}
            <p>{t('summaryUnavailable')}</p>
          </dd>
        )}
      </div>
    </dl>
  );
}
