'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button as UiButton } from '@ui-sdk/react/button';
import { useAuth } from '@/context/authContext';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { Link } from '@/components/ui/Link';
import { cx, focusRing } from '@/components/ui/classes';
import { handleCopyText } from '@/lib/utils';
import { longDateValue } from '@/lib/valueFormatters';
import type { DonorLineProps } from './donor.types';

export function DonorLine({
  wallet,
  depositKind,
  onName,
  preview = false,
}: DonorLineProps) {
  const t = useTranslations('donorLine');
  const locale = useLocale();
  const { isAuthenticated, accountInfo } = useAuth();
  const [outcome, setOutcome] = useState<'copied' | 'copyFailed' | null>(null);
  const scope = useRef({
    mounted: true,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  });
  useEffect(() => {
    const current = scope.current;
    current.mounted = true;
    return () => {
      current.mounted = false;
      clearTimeout(current.timer);
    };
  }, []);
  const report = (next: 'copied' | 'copyFailed') => {
    const current = scope.current;
    if (!current.mounted) return;
    setOutcome(next);
    clearTimeout(current.timer);
    current.timer = setTimeout(() => setOutcome(null), 4000);
  };
  if (!wallet)
    return (
      <div data-donor-line className="grid min-w-0 gap-1">
        <div>
          <Badge kind="neutral" mark="dash" outlined>
            {t('depositNotReturned')}
          </Badge>
        </div>
        {depositKind ? (
          <p className="type-caption-strong">
            {t(
              depositKind === 'proposal_deposit'
                ? 'proposalDeposit'
                : 'poolDeposit',
            )}
          </p>
        ) : null}
        <p className="type-caption text-text-secondary">
          {t('depositExplanation')}
        </p>
      </div>
    );
  const { address, name, cannotCarryName } = wallet;
  const isReader = Boolean(
    !preview &&
    isAuthenticated &&
    wallet.stakeAddress &&
    wallet.stakeAddress === accountInfo?.stakeKeyBech32 &&
    !cannotCarryName,
  );
  const date = name
    ? (longDateValue(name.provedAt, locale) ?? t('dateUnknown'))
    : '';
  return (
    <div data-donor-line className="grid min-w-0 gap-1">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <span
          className="type-mono-small min-w-0 wrap-anywhere"
          title={address}
          translate="no"
        >
          {address.length > 28
            ? `${address.slice(0, 12)}…${address.slice(-8)}`
            : address}
        </span>
        {preview ? null : (
          <UiButton
            aria-label={t('copyAddress', { address })}
            className={cx(
              'text-text-secondary rounded-small ui-hover:bg-state-hover inline-flex min-h-6 min-w-6 shrink-0 cursor-pointer items-center justify-center',
              focusRing,
            )}
            onClick={() => {
              void handleCopyText(
                address,
                () => report('copied'),
                () => report('copyFailed'),
              );
            }}
          >
            <Icon name={outcome === 'copied' ? 'check' : 'copy'} size={16} />
          </UiButton>
        )}
      </div>
      {preview ? null : (
        <span
          role="status"
          aria-atomic="true"
          className="type-caption text-text-secondary empty:sr-only"
        >
          {outcome ? t(outcome) : ''}
        </span>
      )}
      {wallet.additionalAddressCount > 0 ? (
        <p className="type-caption text-text-secondary">
          {t('moreAddresses', { count: wallet.additionalAddressCount })}
        </p>
      ) : null}
      {name ? (
        <>
          {name.lastConfirmed ? (
            <div>
              <Badge kind="neutral" mark="dash" outlined>
                {t('lastConfirmed', { date })}
              </Badge>
            </div>
          ) : null}
          <div className="min-w-0 [overflow-wrap:break-word] whitespace-normal">
            {preview ? (
              <span className="type-label">{name.text}</span>
            ) : (
              <Link href={name.href}>{name.text}</Link>
            )}
          </div>
          <p className="type-caption">{t('controlsWallet')}</p>
          <p className="type-caption text-text-secondary">
            {t(name.kind === 'drep' ? 'drepProfile' : 'entityProfile')}
            {' · '}
            {t(
              name.method === 'signed_message_offline'
                ? 'signedMessageOffline'
                : 'signedMessage',
            )}
            {!name.lastConfirmed && (name.provedAt || !preview) ? (
              <> · {t('proved', { date })}</>
            ) : null}
          </p>
        </>
      ) : null}
      {!name && isReader ? (
        <div>
          <Badge kind="info" mark="square">
            {t('signedInWallet')}
          </Badge>
        </div>
      ) : null}
      {!name && !isReader ? (
        <p className="type-caption-strong">{t('noName')}</p>
      ) : null}
      {cannotCarryName ? (
        <p className="type-caption text-text-secondary">
          {t(
            cannotCarryName === 'script'
              ? 'scriptExplanation'
              : 'noStakeExplanation',
          )}
        </p>
      ) : null}
      {isReader && onName ? (
        <UiButton
          className={cx(
            'type-label text-action-primary rounded-small ui-hover:text-action-primary-hover w-fit cursor-pointer text-start underline underline-offset-4',
            focusRing,
          )}
          onClick={() => onName(wallet)}
        >
          {t(name ? 'manageName' : 'addName')}
        </UiButton>
      ) : null}
    </div>
  );
}
