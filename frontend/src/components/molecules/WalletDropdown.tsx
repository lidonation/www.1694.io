'use client';

import { PreferencesEntry } from '@/components/preferences/PreferencesEntry';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useSessionDrepClaim } from '@/hooks/useSessionDrepClaim';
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
  endGovernanceSession,
  getVerifiedRoles,
  type GovernanceSession,
  switchGovernanceRole,
  type GovernanceRole,
} from '@/auth/governanceSession';
import {
  useGovernanceSession,
  useSetGovernanceSession,
} from '@/components/votingCenter/useVotingCenter';
import { RolePicker } from '@/components/roles/RolePicker';
import {
  continueAfterSignIn,
  isSurveyRole,
  menuRole,
  isWalletRole,
  setWalletMenuOpen,
  setWalletMenuView,
  startRoleSignIn,
  useRoleMenu,
} from '@/components/roles/roleMenu';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useAccountMenu } from '@/context/accountMenuContext';
import { useAuth } from '@/context/authContext';
import {
  ReviewMenuText,
  useReviewMenu,
} from '@/components/review/ReviewMenuEntry';
import { AccountAddressLabel } from '@/components/layout/AccountAddressLabel';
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
  const { menuOpen, view } = useRoleMenu();
  // A header remounted by navigation starts closed, like any other menu.
  useEffect(() => () => setWalletMenuOpen(false), []);
  // Read only when the menu opens; a page that already holds it shares the cache.
  const governance = useGovernanceSession(menuOpen);
  const activeRole = governance.data ?? null;
  const claim = useSessionDrepClaim(menuOpen);
  const roles = useQuery({
    queryKey: ['voting-center', 'menu-roles'],
    queryFn: getVerifiedRoles,
    enabled: menuOpen,
    retry: false,
  });
  const verifiedRoles = Array.isArray(roles.data) ? roles.data : [];
  const {
    profileId,
    voterId,
    address,
    walletName,
    loginFile: signerSession,
    ownership,
    profiles,
  } = useAccountMenu();
  const isOwner = ownership.state === 'owner-claimed';
  const { isAuthenticated } = useAuth();
  const reviewWaiting = useReviewMenu(isAuthenticated);
  function roleLabel(session: GovernanceSession) {
    const { role, delegatedTo } = session;
    const name = roleText(menuRole(role));
    return isSurveyRole(role) || (role === 'stakeholder' && !delegatedTo)
      ? name
      : roleText('votingAs', { role: name });
  }

  let label = t('wallet');
  if (isConnected) label = t('walletConnected');
  else if (activeRole) label = roleLabel(activeRole);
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

  /** A verified role becomes the active one; any other role is signed in from the global popup. */
  function chooseRole(role: GovernanceRole) {
    setRoleError(false);
    if (activeRole && menuRole(activeRole.role) === role) {
      if (
        !isSurveyRole(role) &&
        (role !== 'stakeholder' || activeRole.delegatedTo)
      )
        router.push(routes.votingCenter);
      return;
    }
    const verifiedRole =
      verifiedRoles.find((item) => item.role === role) ??
      verifiedRoles.find((item) => menuRole(item.role) === role);
    if (verifiedRole)
      return switchGovernanceRole(verifiedRole.role).then(
        (session) => {
          setGovernanceSession(session);
          if (
            !isSurveyRole(role) &&
            (role !== 'stakeholder' || session.delegatedTo)
          )
            router.push(routes.votingCenter);
        },
        (error: unknown) => {
          setRoleError(true);
          throw error;
        },
      );
    if (isWalletRole(role) && !isAuthenticated) {
      // Governance roles can be proved without creating a site session.
      return openModal(ModalType.LOGIN, { roleFirst: role });
    }
    startRoleSignIn(role);
  }

  const showRoles = (event: Event) => {
    event.preventDefault();
    setWalletMenuView('roles');
  };
  const rolesRow = (
    <MenuItem
      value="roles"
      onSelect={showRoles}
      className={`${rowClass} data-highlighted:bg-state-hover justify-between gap-3`}
      data-testid="wallet-menu-roles"
    >
      <span className="flex min-w-0 flex-col">
        <span>{roleText('menu')}</span>
        <span className="type-caption text-text-secondary wrap-anywhere">
          {activeRole ? roleLabel(activeRole) : roleText('noneYet')}
        </span>
      </span>
      <Icon name="chevron-right" size={16} />
    </MenuItem>
  );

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
      open={menuOpen}
      presentation="auto"
      pendingAnnouncement={t('signingOut')}
      onOpenChange={(open, details) => {
        if (open && isConnecting) return details.cancel();
        if (open) setSignoutError(false);
        setWalletMenuOpen(open);
      }}
      onAction={(value) => {
        if (value === 'site-signin') {
          continueAfterSignIn('main');
          return openModal(ModalType.LOGIN);
        }
        if (value === 'signout') return signOut();
        if (value === 'role-signout')
          return endGovernanceSession().then(
            () => setGovernanceSession(null),
            (error: unknown) => {
              setRoleError(true);
              throw error;
            },
          );
        if (value.startsWith('role:'))
          return chooseRole(value.slice(5) as GovernanceRole);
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
              isConnected || activeRole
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
            {(isConnected || activeRole) && (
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
        {view === 'roles' ? (
          <RolePicker
            rowClass={rowClass}
            active={activeRole}
            verified={verifiedRoles}
            loading={roles.isPending}
            signedIn={isAuthenticated}
            hasDrepKey={Boolean(dRepIdBech32)}
            onBack={(event) => {
              event.preventDefault();
              setWalletMenuView('main');
            }}
            error={
              roleError && (
                <p
                  role="alert"
                  className="type-caption text-status-danger px-4 py-2"
                >
                  {votingText('failed.body')}
                </p>
              )
            }
          />
        ) : (
          <>
            <div className="border-border-subtle mb-2 border-b px-4 py-3">
              {isConnected && (
                <>
                  {address && <AccountAddressLabel address={address} />}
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
              )}
              {!isConnected && activeRole && (
                <>
                  <p className="type-body-strong">{roleLabel(activeRole)}</p>
                  <p className="type-caption text-text-secondary mb-2">
                    {t('roleOnly')}
                  </p>
                </>
              )}
              {!isConnected && !activeRole && (
                <p className="type-body mb-2">{t('noWallet')}</p>
              )}
              <NetworkLabel network={CONFIGURED_NETWORK} />
            </div>
            {!isConnected && activeRole && (
              <>
                {destination(
                  'voting-center',
                  t('votingCenter'),
                  routes.votingCenter,
                )}
                {rolesRow}
                {claim.canClaim &&
                  claim.drepId &&
                  destination(
                    'claim',
                    t('claimProfile'),
                    routes.profile(claim.drepId),
                  )}
                <MenuItem
                  value="site-signin"
                  className={`${rowClass} data-highlighted:bg-state-hover`}
                >
                  {t('signInSite')}
                </MenuItem>
                <PreferencesEntry />
              </>
            )}
            {!isConnected && !activeRole && (
              <>
                {rolesRow}
                <PreferencesEntry />
              </>
            )}
            {isConnected && (
              <>
                <AccountProfileChoices />
                {rolesRow}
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
                    {destination(
                      'note',
                      t('writeNote'),
                      routes.noteFor(profileId),
                    )}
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
                {claim.canClaim &&
                  claim.drepId &&
                  destination(
                    'claim',
                    t('claimProfile'),
                    routes.profile(claim.drepId),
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
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
