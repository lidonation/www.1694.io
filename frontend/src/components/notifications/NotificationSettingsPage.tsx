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
        <p role="status" className="type-body mt-space-5">
          {t('loading')}
        </p>
      );
    if (session.isError)
      return (
        <div className="mt-space-5">
          <p role="alert" className="type-body-strong">
            {t('error')}
          </p>
          <div className="mt-space-3">
            <Button variant="secondary" onClick={() => void session.refetch()}>
              {t('retry')}
            </Button>
          </div>
        </div>
      );
    return (
      <>
        {notification.roles.length > 1 && voting && (
          <div className="mt-space-5">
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
    <div className="px-space-6 py-space-6 mx-auto w-full max-w-[1040px]">
      <p className="type-caption text-text-secondary">{t('breadcrumb')}</p>
      <h1 className="type-title-xl mt-space-1">{t('title')}</h1>
      <p className="type-body text-text-secondary mt-space-2 max-w-[60ch]">
        {t('intro')}
      </p>
      {body()}
    </div>
  );
}
