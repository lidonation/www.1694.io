'use client';

import { useId } from 'react';
import { useFormatter } from 'next-intl';
import { shortHash } from '@/components/analytics/donationFormat';
import type { CatalystTransfer } from '@/components/analytics/earlyTreasury.types';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import { cx } from '@/components/ui/classes';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { earlyTreasuryPath } from '@/lib/analyticsAddress';
import {
  catalystFundName,
  fundedCatalystFunds,
  type CatalystProposal,
} from '@/lib/catalystProposals';
import { useCatalystTranslations } from './CatalystParts';
import { useCatalystTransfers } from './useCatalystTransfers';

function FundTransfer({
  fund,
  transfer: { firstPaidAt, paid, transactions, funds },
}: {
  fund: number;
  transfer: CatalystTransfer;
}) {
  const t = useCatalystTranslations();
  const format = useFormatter();
  const others = funds.filter((other) => other !== fund);
  return (
    <li data-catalyst-fund-transfer={fund} className="min-w-0">
      <span className="gap-x-space-3 gap-y-space-1 flex flex-wrap items-baseline">
        <span className="font-semibold" translate="no">
          {catalystFundName(fund)}
        </span>
        <Money lovelace={paid} />
        <DateValue value={firstPaidAt} hideEpoch />
        {transactions.map(({ hash }) => (
          <ExplorerLink
            key={hash}
            kind="transaction"
            id={hash}
            label={t('transfers.transaction', { hash: shortHash(hash) })}
          >
            <span className="font-mono">{shortHash(hash)}</span>
          </ExplorerLink>
        ))}
      </span>
      {others.length > 0 && (
        <span className="type-caption text-text-secondary block">
          {t('transfers.also', {
            funds: format.list(others.map(catalystFundName)),
          })}
        </span>
      )}
    </li>
  );
}

/** The treasury transfer behind each fund that funded these proposals, once a label confirms it. */
export function CatalystFundTransfers({
  proposals,
  name,
  className,
}: {
  proposals: readonly CatalystProposal[];
  name: string;
  className?: string;
}) {
  const t = useCatalystTranslations();
  const id = useId();
  const funds = fundedCatalystFunds(proposals);
  const known = useCatalystTransfers(funds.length > 0)?.transfers ?? [];
  const lines = funds.flatMap((fund) =>
    known
      .filter((transfer) => transfer.funds.includes(fund))
      .map((transfer) => ({ fund, transfer })),
  );
  if (!lines.length) return null;
  return (
    <div
      data-catalyst-transfers
      className={cx('type-body-small space-y-space-2', className)}
    >
      <p id={id} className="type-body-strong">
        {t('transfers.title')}
      </p>
      <ul aria-labelledby={id} className="space-y-space-2">
        {lines.map(({ fund, transfer }) => (
          <FundTransfer
            key={`${fund}-${transfer.id}`}
            fund={fund}
            transfer={transfer}
          />
        ))}
      </ul>
      <p className="type-caption text-text-secondary">
        {t('transfers.note', { name })}
      </p>
      <Link href={earlyTreasuryPath}>{t('transfers.more')}</Link>
    </div>
  );
}
