'use client';

import { useLocale, useNow } from 'next-intl';
import { ActionId } from '@/components/governance/ActionId';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { Link } from '@/components/ui/Link';
import { shortenVoterId } from '@/components/voters/voterPresentation';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import { dateValue, instant, isCalendarDate } from '@/lib/valueFormatters';
import { AddressHandleIdentity } from '@/components/molecules/AddressHandleIdentity';
import type { LinkedWalletProps } from './entity.types';
import { useEntityTranslations } from './useEntityTranslations';

const methods = {
  'signed-message': 'wallet.method.signedMessage',
  transaction: 'wallet.method.transaction',
} as const;

/** Spec 17 requirement 11: a proof older than 12 months is only "Last confirmed". */
export function isLastConfirmed(proved: Date, now: Date) {
  const yearAgo = new Date(now);
  yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
  return proved.getTime() < yearAgo.getTime();
}

export function LinkedWallet({
  header,
  children,
  stakeAddress,
  action,
  method,
  provedAt,
  otherActions,
  showHandle = false,
}: LinkedWalletProps) {
  const t = useEntityTranslations();
  const locale = useLocale();
  const now = useNow();
  const { link } = useExternalLinks();
  const proved = instant(provedAt);
  if (!proved) throw new RangeError('Invalid proof date');
  const date = dateValue(
    isCalendarDate(provedAt) ? provedAt : proved,
    locale === 'en' ? 'en-GB' : locale,
    'date',
    now.getTime(),
  );
  const stale = isLastConfirmed(proved, now);
  const short = shortenVoterId(stakeAddress);
  const address = (
    <ActionId
      id={stakeAddress}
      displayId={short}
      copyLabel={t('wallet.copyAddress', { address: stakeAddress })}
      copiedMessage={t('wallet.copied')}
    />
  );
  const methodText = t(methods[method]);
  const statement = t('wallet.statement');
  const disclaimer = t('wallet.disclaimer');
  const shared =
    otherActions === null
      ? t('wallet.sharedUnavailable')
      : otherActions > 0
        ? t('wallet.shared', { count: otherActions })
        : null;
  const when = stale
    ? t('wallet.lastConfirmed', { date })
    : t('wallet.proved', { date });
  const explorer = link('stakeAddress', stakeAddress);
  const name = [
    t('wallet.rowName', {
      address: short,
      statement,
      action: action.title,
      method: methodText,
      date: when,
    }),
    shared,
    disclaimer,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <article
      aria-label={name}
      data-linked-wallet={stale ? 'last-confirmed' : 'proved'}
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-3 p-space-5 flex min-w-0 flex-col items-start border wrap-anywhere"
    >
      {header}
      {stale && (
        <Badge kind="neutral" outlined mark="dash">
          {when}
        </Badge>
      )}
      {/* Proof, signing and review flows keep the bare address and layout. */}
      {showHandle ? (
        <AddressHandleIdentity address={stakeAddress}>
          {address}
        </AddressHandleIdentity>
      ) : (
        address
      )}
      <p className="type-body-strong">{statement}</p>
      <span className="inline-flex min-w-0 [&>a]:min-h-11">
        <Link href={action.href}>{action.title}</Link>
      </span>
      <p className="type-body-small text-text-secondary">
        {stale ? methodText : `${methodText} · ${when}`}
      </p>
      {shared && (
        <p className="type-body-small gap-space-2 flex items-start">
          <span className="pt-space-1 inline-flex">
            <Icon name="info" size={16} />
          </span>
          {shared}
        </p>
      )}
      <p className="type-body-small">{disclaimer}</p>
      <span className="inline-flex [&>a]:min-h-11">
        <Link
          href={explorer.href}
          external={explorer.external}
          aria-label={t('wallet.viewAddressName', {
            address: short,
            destination: explorer.destination,
          })}
        >
          {t('wallet.viewAddress')}
        </Link>
      </span>
      {children}
    </article>
  );
}
