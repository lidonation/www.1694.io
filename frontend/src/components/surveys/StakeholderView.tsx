'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { governanceActionRef } from '@/lib/governanceActionId';
import { getActionAssignment } from '@/services/requests/surveyLinks';
import { surveyPath } from './surveyRows';

/** One read per action, whichever form of its ID the caller holds. */
export function useActionAssignment(action: string, enabled: boolean) {
  return useQuery({
    queryKey: [
      'surveys',
      'action-assignment',
      governanceActionRef(action) ?? action,
    ],
    queryFn: ({ signal }) => getActionAssignment(action, signal),
    enabled,
    retry: false,
  });
}

/** The way into an open action's stakeholder poll; prominent until it has answers. */
export function StakeholderViewCta({
  poll,
  prominent,
}: {
  poll: { txHash: string; index: number };
  prominent: boolean;
}) {
  const t = useTranslations('votingCenter.actionSentiment');
  const href = surveyPath({ tx_hash: poll.txHash, survey_index: poll.index });
  if (!prominent)
    return (
      <div>
        <Button variant="secondary" href={href}>
          {t('share')}
        </Button>
      </div>
    );
  return (
    <div
      className="border-border-subtle bg-surface-sunken rounded-large p-space-6 gap-space-3 grid justify-items-center text-center"
      data-share-view
    >
      <p className="type-title-md">{t('beFirst')}</p>
      <p className="text-text-secondary max-w-[48ch]">{t('beFirstBody')}</p>
      <Button href={href}>{t('share')}</Button>
    </div>
  );
}
