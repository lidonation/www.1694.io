'use client';

import { useTranslations } from 'next-intl';
import {
  useGovernanceSession,
  votingCenterSession,
} from '@/components/votingCenter/useVotingCenter';
import { NotificationSubscriptions } from '@/components/molecules/NotificationSubscriptions';
import { Button } from '@/components/ui/Button';

export function NotificationSettingsPage() {
  const t = useTranslations('notificationMenu.settingsPage');
  const session = useGovernanceSession(true, true);
  const voting = votingCenterSession(session.data);

  function body() {
    // Notification reads reject stale identities while the session is being checked.
    if (session.isPending || session.isFetching)
      return (
        <p role="status" className="type-body mt-5">
          {t('loading')}
        </p>
      );
    if (session.isError)
      return (
        <div className="mt-5">
          <p role="alert" className="type-body-strong">
            {t('error')}
          </p>
          <div className="mt-3">
            <Button variant="secondary" onClick={() => void session.refetch()}>
              {t('retry')}
            </Button>
          </div>
        </div>
      );
    return <NotificationSubscriptions session={voting} />;
  }

  return (
    <div className="mx-auto w-full max-w-[1040px] px-8 py-8">
      <p className="type-caption text-text-secondary">{t('breadcrumb')}</p>
      <h1 className="type-title-xl mt-1">{t('title')}</h1>
      <p className="type-body text-text-secondary mt-1.5 max-w-[60ch]">
        {t('intro')}
      </p>
      {(voting || session.isError) && (
        <div className="mt-3">
          <Button variant="text" href="/voting-center">
            {t('verifyAction')}
          </Button>
        </div>
      )}
      {body()}
    </div>
  );
}
