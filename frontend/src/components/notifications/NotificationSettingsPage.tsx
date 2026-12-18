'use client';

import { useTranslations } from 'next-intl';
import { useGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { NotificationSubscriptions } from '@/components/molecules/NotificationSubscriptions';
import { Button } from '@/components/ui/Button';
import { RadioGroup } from '@/components/ui/RadioGroup';
import {
  pickNotificationRole,
  useNotificationRole,
} from '@/hooks/useNotificationRole';

export function NotificationSettingsPage() {
  const t = useTranslations('notificationMenu.settingsPage');
  const roleLabel = useTranslations('votingCenter.roleAccess');
  const session = useGovernanceSession(true, true);
  const notification = useNotificationRole(session.data, !session.isFetching);
  const voting = notification.session;

  function body() {
    // Notification reads reject stale identities while the session is being checked.
    if (session.isPending || session.isFetching || notification.pending)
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
    return (
      <>
        {notification.roles.length > 1 && voting && (
          <div className="mt-5">
            <RadioGroup
              horizontal
              label={t('roleLabel')}
              value={voting.role}
              onValueChange={pickNotificationRole}
              options={notification.roles.map(({ role }) => ({
                value: role,
                label: roleLabel(role),
              }))}
            />
          </div>
        )}
        <NotificationSubscriptions session={voting} />
      </>
    );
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
