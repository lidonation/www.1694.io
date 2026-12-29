'use client';
import { useStartProfileEdit } from '@/hooks/useStartProfileEdit';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useSessionDrepClaim } from '@/hooks/useSessionDrepClaim';
import { Button as UiButton } from '@ui-sdk/react/button';
import { Link } from '@/navigation';
import { useWallet } from '@/context/globalContext';
import { useGetUserNotificationQuery } from '@/hooks/useGetUserNotificationQuery';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { AccountAddressLabel } from '@/components/layout/AccountAddressLabel';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { accountDestinations as routes } from './header.types';
import { AccountProfileChoices } from './AccountProfileChoices';
import { useAccountMenu } from '@/context/accountMenuContext';
import { openWalletMenu } from '@/components/roles/roleMenu';
import { useAuth } from '@/context/authContext';
import {
  ReviewMenuText,
  useReviewMenu,
} from '@/components/review/ReviewMenuEntry';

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
          <li key={item.id} className="py-space-3">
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
          <span className="gap-space-3 flex items-center">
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
  const t = useTranslations('walletMenu');
  const roleText = useTranslations('votingCenter.roleAccess');
  const { disconnectWallet } = useWallet();
  const claim = useSessionDrepClaim();
  const { profileId, voterId, address, walletName, loginFile, ownership } =
    useAccountMenu();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const shortAddress =
    address.length > 20
      ? `${address.slice(0, 9)}…${address.slice(-5)}`
      : address;

  const startProfileEdit = useStartProfileEdit(profileId);
  const { isAuthenticated } = useAuth();
  const reviewWaiting = useReviewMenu(isAuthenticated);
  function editProfile(event: React.MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    startProfileEdit(event, onNavigate);
  }

  return (
    <div className="mobile-menu-account px-space-4 pt-space-4">
      <div className="border-border-subtle mb-space-2 gap-space-3 pb-space-4 flex items-center border-b">
        <Icon name="wallet" size={20} />
        <div className="min-w-0 flex-1">
          {address && <AccountAddressLabel address={address} />}
          <p className="type-mono-small wrap-anywhere" title={address}>
            {shortAddress}
          </p>
          <p className="type-caption text-text-secondary wrap-anywhere">
            {loginFile
              ? t('loginFile')
              : t('connectedWith', {
                  wallet: walletName || t('walletFallback'),
                })}
          </p>
        </div>
        <NetworkLabel network={CONFIGURED_NETWORK} />
      </div>
      <AccountProfileChoices mobile />
      {reviewWaiting !== null && (
        <Link className="mobile-menu-row" href="/review" onClick={onNavigate}>
          <ReviewMenuText waiting={reviewWaiting} />
        </Link>
      )}
      <Link
        className="mobile-menu-row"
        href={routes.votingCenter}
        onClick={onNavigate}
      >
        {t('votingCenter')}
      </Link>
      <UiButton
        className="mobile-menu-row w-full"
        data-testid="mobile-menu-roles"
        onClick={() => {
          onNavigate();
          openWalletMenu('roles');
        }}
      >
        {roleText('menu')}
      </UiButton>
      {ownership.state === 'owner-claimed' && profileId && (
        <>
          <Link
            className="mobile-menu-row"
            href={routes.profile(profileId)}
            onClick={onNavigate}
          >
            {t('myProfile')}
          </Link>
          <Link
            className="mobile-menu-row"
            href={routes.edit}
            data-profile-edit
            onClick={editProfile}
          >
            {t('editProfile')}
          </Link>
          <Link
            className="mobile-menu-row"
            href={routes.noteFor(profileId)}
            onClick={onNavigate}
          >
            {t('writeNote')}
          </Link>
        </>
      )}
      {claim.canClaim && claim.drepId && (
        <Link
          className="mobile-menu-row"
          href={routes.profile(claim.drepId)}
          onClick={onNavigate}
        >
          {t('claimProfile')}
        </Link>
      )}
      {voterId && (
        <Link
          className="mobile-menu-row"
          href={routes.voter(voterId)}
          onClick={onNavigate}
        >
          {t('myVoter')}
        </Link>
      )}
      <div className="border-border-subtle mt-space-2 pt-space-2 border-t">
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
          {loginFile ? t('signOut') : t('switchWallet')}
        </UiButton>
        {signOutFailed && (
          <p
            role="alert"
            className="type-body-small text-status-danger py-space-2"
          >
            {t('signoutError')}
          </p>
        )}
      </div>
    </div>
  );
}
