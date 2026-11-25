'use client';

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
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { Link } from '@/navigation';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useGetOwnership } from '@/hooks/useGetOwnership';
import { CONFIGURED_NETWORK_NAME } from '@/constants/urls';
import { setItemToLocalStorage } from '@/lib';
import { AuthMethod } from '../../../types/auth';

const rowClass =
  'type-body ui-focus:outline-focus-ring flex min-h-11 w-full cursor-pointer items-center rounded-small px-4 py-2 text-start no-underline ui-focus:outline-2 ui-focus:-outline-offset-2';

export function WalletDropdown() {
  const t = useTranslations('walletMenu');
  const { wallet, user, activeWallet, disconnectWallet, setUserInfo } =
    useWallet();
  const { openModal } = useModals();
  const [signoutError, setSignoutError] = useState(false);
  const { isConnected, isConnecting, stakeKeyBech32, dRepIdBech32 } = wallet;
  const profileId =
    user.dRepProfilesClaimed?.[0]?.claimedDRepBech32 || dRepIdBech32;
  const voterId = dRepIdBech32 || stakeKeyBech32;
  const { ownership, isOwnershipLoading, isError } = useGetOwnership({
    drepId: isConnected ? profileId || '' : '',
    voterId: isConnected ? voterId || '' : '',
  });
  const isOwner = ownership?.result === true && !isOwnershipLoading && !isError;
  let label = t('wallet');
  if (isConnected) label = t('walletConnected');
  if (isConnecting) label = t('connecting');
  const fileSession = activeWallet === AuthMethod.LOGIN_FILE;
  const address = stakeKeyBech32 || dRepIdBech32;

  async function signOut() {
    setSignoutError(false);
    try {
      await disconnectWallet();
    } catch (error) {
      setSignoutError(true);
      throw error;
    }
  }

  // Same draft hand-off as the profile card's Edit action.
  function startProfileEdit() {
    setUserInfo({ dRepClaimInfo: { dRepIDToClaimBech32: profileId } });
    setItemToLocalStorage('isUpdating', true);
  }

  function destination(
    value: string,
    text: string,
    href: string,
    onSelect?: () => void,
  ) {
    return (
      <MenuItem
        value={value}
        render={<Link href={href} />}
        onSelect={onSelect}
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
        if (value === 'signout') return signOut();
      }}
    >
      <Tooltip type="label">
        <TooltipTrigger
          render={
            <MenuTrigger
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
        <TooltipContent side="bottom" sideOffset={8} className="bg-surface-raised border-border-control type-caption rounded-small border px-2 py-1">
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
                {fileSession ? t('loginFile') : t('connected')}
              </p>
            </>
          ) : (
            <p className="type-body mb-2">{t('noWallet')}</p>
          )}
          <NetworkLabel
            network={
              CONFIGURED_NETWORK_NAME === 'preview' ? 'preview' : 'mainnet'
            }
          />
        </div>
        {!isConnected ? (
          <MenuItem
            value="connect"
            className={`${rowClass} bg-action-primary text-action-on-primary data-highlighted:bg-action-primary-hover justify-center`}
            data-testid="header-connect-wallet-button"
          >
            {t('connect')}
          </MenuItem>
        ) : (
          <>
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
                {destination('note', t('writeNote'), routes.note)}
              </>
            )}
            {voterId &&
              destination('voter', t('myVoter'), routes.voter(voterId))}
            {!isOwner &&
              !isOwnershipLoading &&
              !isError &&
              destination(
                'claim',
                t('claimProfile'),
                routes.claim(dRepIdBech32),
              )}
            <MenuSeparator className="border-border-subtle my-2 border-t" />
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
              {fileSession ? t('signOut') : t('switchWallet')}
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
