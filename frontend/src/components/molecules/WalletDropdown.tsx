'use client';

import { PreferencesEntry } from '@/components/preferences/PreferencesEntry';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from '@ui-sdk/react/menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { accountDestinations as routes } from '@/components/layout/header.types';
import { Icon } from '@/components/ui/Icon';
import { tooltipContent } from '@/components/ui/classes';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { Link, useRouter } from '@/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  getVerifiedRoles,
  switchGovernanceRole,
} from '@/auth/governanceSession';
import { useSetGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useAccountMenu } from '@/context/accountMenuContext';
import { useAuth } from '@/context/authContext';
import {
  ReviewMenuText,
  useReviewMenu,
} from '@/components/review/ReviewMenuEntry';
import { AccountProfileChoices } from '@/components/layout/AccountProfileChoices';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { useMyDonations } from '@/hooks/useMyDonations';
import { useStartProfileEdit } from '@/hooks/useStartProfileEdit';

const rowClass =
  'type-body ui-focus:outline-focus-ring flex min-h-11 w-full cursor-pointer items-center rounded-small px-4 py-2 text-start no-underline ui-focus:outline-2 ui-focus:-outline-offset-2';

export function WalletDropdown() {
  const t = useTranslations('walletMenu');
  const roleText = useTranslations('votingCenter.roleAccess');
  const votingText = useTranslations('votingCenter');
  const router = useRouter();
  const setGovernanceSession = useSetGovernanceSession();
  const donationText = useTranslations('myDonations');
  const { query: donations } = useMyDonations();
  const { wallet, disconnectWallet } = useWallet();
  const { openModal } = useModals();
  const [signoutError, setSignoutError] = useState(false);
  const [roleError, setRoleError] = useState(false);
  const { isConnected, isConnecting, dRepIdBech32 } = wallet;
  const roles = useQuery({
    queryKey: ['voting-center', 'menu-roles'],
    queryFn: getVerifiedRoles,
    enabled: isConnected,
    retry: false,
  });
  const {
    profileId,
    voterId,
    address,
    walletName,
    loginFile: signerSession,
    ownership,
    profiles,
    canClaimProfile,
  } = useAccountMenu();
  const isOwner = ownership.state === 'owner-claimed';
  const { isAuthenticated, requestSignIn } = useAuth();
  const reviewWaiting = useReviewMenu(isAuthenticated);
  let label = t('wallet');
  if (isConnected) label = t('walletConnected');
  if (isConnecting) label = t('connecting');

  async function signOut() {
    setSignoutError(false);
    try {
      await disconnectWallet();
    } catch (error) {
      setSignoutError(true);
      throw error;
    }
  }

  const startProfileEdit = useStartProfileEdit(profileId);

  function destination(
    value: string,
    text: React.ReactNode,
    href: string,
    onSelect?: React.MouseEventHandler<HTMLAnchorElement>,
  ) {
    return (
      <MenuItem
        value={value}
        render={
          <Link
            href={href}
            data-profile-edit={onSelect ? true : undefined}
            onClick={onSelect}
          />
        }
        className={`${rowClass} data-highlighted:bg-state-hover`}
      >
        {text}
      </MenuItem>
    );
  }

  return (
    <Menu
      pendingAnnouncement={t('signingOut')}
      onOpenChange={(open, details) => {
        if (open && isConnecting) details.cancel();
        else if (open) setSignoutError(false);
      }}
      onAction={(value) => {
        if (value === 'connect') return openModal(ModalType.LOGIN);
        if (value === 'claim')
          return requestSignIn({ kind: 'claim', drepId: dRepIdBech32 || '' });
        if (value === 'signout') return signOut();
        const role =
          Array.isArray(roles.data) &&
          roles.data.find((item) => value === `vote-as-${item.role}`);
        if (role) {
          setRoleError(false);
          return switchGovernanceRole(role.role).then(
            (session) => {
              setGovernanceSession(session);
              router.push(routes.votingCenter);
            },
            (error: unknown) => {
              setRoleError(true);
              throw error;
            },
          );
        }
      }}
    >
      <Tooltip type="label">
        <TooltipTrigger
          render={
            <MenuTrigger
              data-wallet-trigger
              aria-label={label}
              aria-busy={isConnecting || undefined}
              aria-disabled={isConnecting || undefined}
              className="header-icon-button"
              data-testid="header-wallet-button"
            />
          }
        >
          <span
            className={
              isConnected
                ? 'text-action-primary relative inline-flex'
                : 'relative inline-flex'
            }
          >
            <span
              className={isConnecting ? 'motion-safe:animate-spin' : undefined}
            >
              <Icon
                name={isConnecting ? 'loader-circle' : 'wallet'}
                size={20}
              />
            </span>
            {isConnected && (
              <span className="bg-surface-raised absolute -right-1 -bottom-1 rounded-full">
                <Icon name="check" size={16} />
              </span>
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={8} className={tooltipContent}>
          {label}
        </TooltipContent>
      </Tooltip>
      <MenuContent
        side="bottom"
        align="end"
        sideOffset={8}
        collisionPadding={16}
        finalFocus="trigger"
        aria-label={t('wallet')}
        className="border-border-control bg-surface-raised text-text-primary rounded-medium z-50 max-h-[var(--available-height,80vh)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto border p-2 shadow-lg"
      >
        <div className="border-border-subtle mb-2 border-b px-4 py-3">
          {isConnected ? (
            <>
              {address && (
                <p className="type-body-strong break-all" title={address}>
                  {address.length > 16
                    ? `${address.slice(0, 8)}…${address.slice(-4)}`
                    : address}
                </p>
              )}
              <p className="type-caption text-text-secondary mb-2">
                {signerSession
                  ? t('loginFile')
                  : t('connectedWith', {
                      wallet: walletName || t('walletFallback'),
                    })}
              </p>
            </>
          ) : (
            <p className="type-body mb-2">{t('noWallet')}</p>
          )}
          <NetworkLabel network={CONFIGURED_NETWORK} />
        </div>
        {!isConnected ? (
          <>
            <MenuItem
              value="connect"
              className={`${rowClass} bg-action-primary text-action-on-primary data-highlighted:bg-action-primary-hover justify-center`}
              data-testid="header-connect-wallet-button"
            >
              {t('connect')}
            </MenuItem>
            <PreferencesEntry />
          </>
        ) : (
          <>
            <AccountProfileChoices />
            {Array.isArray(roles.data) &&
              roles.data.map(({ role, credential }) => (
                <MenuItem
                  key={role}
                  value={`vote-as-${role}`}
                  className={`${rowClass} data-highlighted:bg-state-hover wrap-anywhere`}
                >
                  {roleText('active', { role: roleText(role), credential })}
                </MenuItem>
              ))}
            {profiles.length > 1 && (
              <MenuSeparator className="border-border-subtle my-2 border-t" />
            )}
            {reviewWaiting !== null &&
              destination(
                'review',
                <ReviewMenuText waiting={reviewWaiting} />,
                '/review',
              )}
            {destination(
              'voting-center',
              t('votingCenter'),
              routes.votingCenter,
            )}
            {isOwner && profileId && (
              <>
                {destination(
                  'profile',
                  t('myProfile'),
                  routes.profile(profileId),
                )}
                {destination(
                  'edit',
                  t('editProfile'),
                  routes.edit,
                  startProfileEdit,
                )}
                {destination('note', t('writeNote'), routes.noteFor(profileId))}
              </>
            )}
            {voterId &&
              destination('voter', t('myVoter'), routes.voter(voterId))}
            {Boolean(donations.data?.length) &&
              destination(
                'donations',
                donationText('title'),
                routes.myDonations,
              )}
            {!isOwner && canClaimProfile && (
              <MenuItem
                value="claim"
                className={`${rowClass} data-highlighted:bg-state-hover`}
              >
                {t('claimProfile')}
              </MenuItem>
            )}
            <MenuSeparator className="border-border-subtle my-2 border-t" />
            <PreferencesEntry />
            {roleError && (
              <p
                role="alert"
                className="type-caption text-status-danger px-4 py-2"
              >
                {votingText('failed.body')}
              </p>
            )}
            {signoutError && (
              <p
                role="alert"
                className="type-caption text-status-danger px-4 py-2"
              >
                {t('signoutError')}
              </p>
            )}
            <MenuItem
              value="signout"
              className={`${rowClass} text-status-danger data-highlighted:bg-state-hover`}
            >
              {signerSession ? t('signOut') : t('switchWallet')}
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
