'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button as UiButton } from '@ui-sdk/react/button';
import { Link } from '@/navigation';
import { useWallet } from '@/context/globalContext';
import { useGetUserNotificationQuery } from '@/hooks/useGetUserNotificationQuery';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { CONFIGURED_NETWORK_ID } from '@/constants/urls';
import { mobileAccountRoutes } from './mobile-menu.types';
import { AuthMethod } from '../../../types/auth';

export function MobileMenuNotifications() {
  const t = useTranslations('shell');
  const {
    user: {
      signatureData: { currentSignatureId },
    },
  } = useWallet();
  const {
    notifications = [],
    loading,
    isError,
    refetch,
  } = useGetUserNotificationQuery({
    recipientId: currentSignatureId ?? '',
  });
  const visible = notifications.filter((item) => !item.isArchived);
  const unread = visible.filter((item) => !item.isRead).length;
  function renderNotifications() {
    if (loading) return <p role="status">{t('notificationsLoading')}</p>;
    if (isError)
      return (
        <div role="alert">
          <p>{t('notificationsFailed')}</p>
          <Button
            variant="text"
            onClick={() => {
              void refetch();
            }}
          >
            {t('retry')}
          </Button>
        </div>
      );
    if (!visible.length) return <p>{t('notificationsEmpty')}</p>;
    return (
      <ul className="divide-border-subtle divide-y">
        {visible.map((item) => (
          <li key={item.id} className="py-3">
            <h3 className="type-body-strong wrap-anywhere">{item.title}</h3>
            {!item.isRead && (
              <span className="type-caption-strong">{t('unread')}</span>
            )}
            <p className="type-body-small wrap-anywhere whitespace-pre-wrap">
              {item.message}
            </p>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Modal
      title={t('notifications')}
      trigger={
        <UiButton className="mobile-menu-row w-full justify-between">
          <span className="flex items-center gap-3">
            <Icon name="bell" size={20} />
            {t('notifications')}
          </span>{' '}
          <span className="type-body-small text-text-secondary">
            {!loading && !isError && t('unreadCount', { count: unread })}
          </span>
        </UiButton>
      }
    >
      {renderNotifications()}
    </Modal>
  );
}

export function MobileMenuAccount({ onNavigate }: { onNavigate: () => void }) {
  const t = useTranslations('shell');
  const {
    wallet: { stakeKeyBech32 },
    user: { dRepProfilesClaimed },
    activeWallet,
    setUserInfo,
    disconnectWallet,
  } = useWallet();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const profileId = dRepProfilesClaimed?.[0]?.claimedDRepBech32;
  const address = stakeKeyBech32 ?? '';
  const shortAddress =
    address.length > 20
      ? `${address.slice(0, 9)}…${address.slice(-5)}`
      : address;

  function editProfile(event: React.MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    setUserInfo({ dRepClaimInfo: { dRepIDToClaimBech32: profileId } });
    try {
      localStorage.setItem('isUpdating', 'true');
    } catch {}
    onNavigate();
  }

  return (
    <div className="mobile-menu-account px-4 pt-4">
      <div className="border-border-subtle mb-2 flex items-center gap-3 border-b pb-4">
        <Icon name="wallet" size={20} />
        <div className="min-w-0 flex-1">
          <p className="type-mono-small wrap-anywhere" title={address}>
            {shortAddress}
          </p>
          <p className="type-caption text-text-secondary">{t('connected')}</p>
        </div>
        <NetworkLabel
          network={CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview'}
        />
      </div>
      {profileId ? (
        <>
          <Link
            className="mobile-menu-row"
            href={mobileAccountRoutes.profile(profileId)}
            onClick={onNavigate}
          >
            {t('myProfile')}
          </Link>
          <Link
            className="mobile-menu-row"
            href={mobileAccountRoutes.editProfile}
            onClick={editProfile}
          >
            {t('editProfile')}
          </Link>
          <Link
            className="mobile-menu-row"
            href={mobileAccountRoutes.writeNote}
            onClick={onNavigate}
          >
            {t('writeNote')}
          </Link>
        </>
      ) : (
        <Link
          className="mobile-menu-row"
          href={mobileAccountRoutes.claimProfile}
          onClick={onNavigate}
        >
          {t('claimProfile')}
        </Link>
      )}
      {address && (
        <Link
          className="mobile-menu-row"
          href={mobileAccountRoutes.voter(address)}
          onClick={onNavigate}
        >
          {t('myVoterPage')}
        </Link>
      )}
      <div className="border-border-subtle mt-2 border-t pt-2">
        <UiButton
          className="mobile-menu-row text-status-danger w-full data-pending:cursor-progress"
          onClick={async () => {
            setSignOutFailed(false);
            try {
              await disconnectWallet();
              onNavigate();
            } catch {
              setSignOutFailed(true);
            }
          }}
        >
          {activeWallet === AuthMethod.LOGIN_FILE
            ? t('signOut')
            : t('signOutSwitch')}
        </UiButton>
        {signOutFailed && (
          <p role="alert" className="type-body-small text-status-danger py-2">
            {t('signOutFailed')}
          </p>
        )}
      </div>
    </div>
  );
}
