'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button as UiButton } from '@ui-sdk/react/button';
import { Money } from '@/components/formatting/Money';
import { Table } from '@/components/ui/Table';
import { Button } from '@/components/ui/Button';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { cx, focusRing } from '@/components/ui/classes';
import { longDateValue } from '@/lib/valueFormatters';
import { shortAddress, wholeAda } from './donationFormat';
import { DonorLine } from './DonorLine';
import { useTreasuryTranslations } from './useTreasuryTranslations';
import type { DonationRowsProps } from './donor.types';
import type { TreasuryDonation } from './treasury.types';

const PREVIEW_ROWS = 6;
const DEPOSIT_REFERENCE = {
  proposal_deposit: 'governanceActionReference',
  pool_deposit: 'stakePoolReference',
} as const;

export function DonationRows({ rows, onName, onClaim }: DonationRowsProps) {
  const t = useTreasuryTranslations();
  const donor = useTranslations('donorLine');
  const locale = useLocale();
  const [all, setAll] = useState(false);
  const table = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!all) return;
    // The shared Table renders both layouts; the hidden link cannot take focus.
    for (const link of table.current?.querySelectorAll<HTMLAnchorElement>(
      '[data-first-revealed] a',
    ) ?? []) {
      link.focus();
      if (link === document.activeElement) break;
    }
  }, [all]);
  const amount = (row: TreasuryDonation) => <Money {...wholeAda(row.amount)} />;
  const paidFrom = (row: TreasuryDonation) => {
    if (row.kind === 'deposit_not_returned')
      return <DonorLine depositKind={row.depositKind} />;
    return (
      <div className="min-w-0">
        {row.wallets.length ? (
          <ul className="divide-border-subtle divide-y">
            {row.wallets.map((wallet) => (
              <li
                key={wallet.stakeAddress ?? wallet.address}
                className="py-space-3 first:pt-0 last:pb-0"
              >
                <DonorLine
                  wallet={wallet}
                  onName={onName ? (wallet) => onName(wallet, row) : undefined}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="type-caption text-text-secondary">
            {t('addressUnknown')}
          </p>
        )}
        {onClaim &&
        row.wallets.some(
          (wallet) =>
            !wallet.name && !wallet.cannotCarryName && wallet.stakeAddress,
        ) ? (
          <UiButton
            className={cx(
              'type-label text-action-primary rounded-small ui-hover:text-action-primary-hover mt-space-3 cursor-pointer text-start underline underline-offset-4',
              focusRing,
            )}
            onClick={() => onClaim(row)}
          >
            {donor(row.wallets.length > 1 ? 'isOneYours' : 'isYours')}
          </UiButton>
        ) : null}
      </div>
    );
  };
  const transaction = (row: TreasuryDonation) => (
    <DonationTransaction
      row={row}
      firstRevealed={all && row.reference === rows[PREVIEW_ROWS]?.reference}
    />
  );
  if (!rows.length)
    return <p className="type-body-small mt-space-4">{t('noDonations')}</p>;
  return (
    <div ref={table} className="mt-space-4 gap-space-3 grid min-w-0">
      <Table
        caption={t('donations')}
        density="compact"
        rows={all ? rows : rows.slice(0, PREVIEW_ROWS)}
        getRowKey={(row) => row.reference}
        renderCard={(row) => (
          <div className="gap-space-3 grid min-w-0">
            <div className="gap-space-3 flex min-w-0 items-start justify-between">
              {transaction(row)}
              <span className="type-body-small shrink-0 text-end tabular-nums">
                {amount(row)}
              </span>
            </div>
            <dl>
              <dt className="type-caption-strong text-text-secondary mb-space-2">
                {donor('paidFrom')}
              </dt>
              <dd>{paidFrom(row)}</dd>
            </dl>
          </div>
        )}
        columns={[
          {
            key: 'transaction',
            header: t('transaction'),
            width: '30%',
            className: 'align-top',
            cell: transaction,
          },
          {
            key: 'paidFrom',
            header: donor('paidFrom'),
            width: '48%',
            className: 'align-top',
            cell: paidFrom,
          },
          {
            key: 'amount',
            header: t('amount'),
            width: '22%',
            align: 'end',
            className: 'align-top tabular-nums wrap-anywhere',
            cell: amount,
          },
        ]}
      />
      <p className="type-caption text-text-secondary">{donor('explanation')}</p>
      {rows.length > PREVIEW_ROWS && !all ? (
        <Button variant="secondary" onClick={() => setAll(true)}>
          {t('showRows', { count: rows.length })}
        </Button>
      ) : null}
    </div>
  );
}

function DonationTransaction({
  row,
  firstRevealed,
}: {
  row: TreasuryDonation;
  firstRevealed: boolean;
}) {
  const t = useTranslations('donorLine');
  const locale = useLocale();
  const shortened = shortAddress(row.transaction, 12, 8);
  const date = longDateValue(row.occurredAt, locale);
  return (
    <div
      data-first-revealed={firstRevealed || undefined}
      className="gap-space-1 grid min-w-0"
    >
      <ExplorerLink kind="transaction" id={row.transaction} label={shortened}>
        <span className="type-mono-small wrap-anywhere" translate="no">
          {shortened}
        </span>
      </ExplorerLink>
      <p className="type-caption text-text-secondary">
        {date ? (
          <time dateTime={row.occurredAt}>{date}</time>
        ) : (
          t('dateUnknown')
        )}
      </p>
      <p className="type-caption text-text-secondary">
        {t('epoch', { epoch: row.epoch })}
      </p>
      {row.kind === 'deposit_not_returned' && row.depositKind ? (
        <p className="type-caption text-text-secondary wrap-anywhere">
          {t.rich(DEPOSIT_REFERENCE[row.depositKind], {
            id: (chunks) => <bdi translate="no">{chunks}</bdi>,
            reference: row.reference,
          })}
        </p>
      ) : null}
    </div>
  );
}
