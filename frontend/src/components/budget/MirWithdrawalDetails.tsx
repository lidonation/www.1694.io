'use client';
import { useId, useState, type ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { CatalystFunds } from '@/components/analytics/CatalystFunds';
import { shortAddress, shortHash } from '@/components/analytics/donationFormat';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import { ReportButton } from '@/components/reports/ReportProvider';
import { Badge } from '@/components/ui/Badge';
import { raisedPanel } from '@/components/ui/classes';
import { ExplorerLink, ExternalLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { Pagination } from '@/components/ui/Pagination';
import { Table } from '@/components/ui/Table';
import { recordHandoff, siteOf } from '@/lib/external/recordHandoff';
import {
  parseWithdrawalId,
  shareOfBalance,
  transactionPeriod,
  withdrawalName,
  type MirWithdrawalRecord,
  type PaymentLabelRecord,
} from '@/lib/mirWithdrawal';
import { proposalPath } from '@/lib/proposalDetail';
import { PaidDates } from './PaidDates';
import { useProposalCardTranslations } from './useProposalCardTranslations';

const PAGE_SIZE = 25;
const note = 'type-body-small text-text-secondary';

type Part = { withdrawal: MirWithdrawalRecord };
type Labelled = Part & { label: PaymentLabelRecord | null };

/** Says whether a source confirms the purpose. The report on October 2021 confirms none. */
export function PurposeBadge({ label }: Pick<Labelled, 'label'>) {
  const t = useProposalCardTranslations();
  if (!label)
    return (
      <Badge kind="neutral" outlined mark="ring">
        {t('withdrawal.unconfirmed')}
      </Badge>
    );
  return label.purpose ? (
    <Badge kind="neutral" outlined mark="tick">
      {t('withdrawal.confirmed')}
    </Badge>
  ) : null;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-space-4 min-w-0">
      <h2 id={id} className="type-title-md">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Wallets({ wallets }: Pick<MirWithdrawalRecord, 'wallets'>) {
  const link = (stakeAddress: string) => (
    <ExplorerLink
      kind="stakeAddress"
      id={stakeAddress}
      label={shortAddress(stakeAddress)}
    />
  );
  if (wallets.length === 1) return link(wallets[0].stakeAddress);
  return (
    <ul className="space-y-space-1">
      {wallets.map(({ stakeAddress, paid }) => (
        <li
          key={stakeAddress}
          className="gap-x-space-3 flex flex-wrap justify-between"
        >
          {link(stakeAddress)}
          <Money lovelace={paid} context="signing" />
        </li>
      ))}
    </ul>
  );
}

function Summary({ withdrawal }: Part) {
  const t = useTranslations('mirWithdrawal');
  const card = useProposalCardTranslations();
  const format = useFormatter();
  const { pot, kind, epoch, spendableEpoch, recipients, wallets, notPaid } =
    withdrawal;
  const missing = card('withdrawal.notOnRecord');
  const share = shareOfBalance(withdrawal);
  const { before, after } = withdrawal.potBalance;
  const ada = (lovelace: string | undefined) =>
    lovelace === undefined ? (
      missing
    ) : (
      <Money lovelace={lovelace} context="signing" />
    );
  const facts: [string, ReactNode][] = [
    [card('paid'), ada(withdrawal.paid)],
    [t('certified'), ada(withdrawal.certified)],
    [t('paidFrom'), card(`withdrawal.${pot}`)],
    [
      t('date'),
      <PaidDates key="date" {...transactionPeriod(withdrawal.transactions)} />,
    ],
    [
      t('epoch'),
      spendableEpoch === null
        ? epoch
        : t('spendable', { epoch, spendable: spendableEpoch }),
    ],
    wallets.length
      ? [
          t('wallet', { count: wallets.length }),
          <Wallets key="wallets" wallets={wallets} />,
        ]
      : [
          card('withdrawal.recipients'),
          recipients ? t('wallets', { count: recipients.count }) : missing,
        ],
    ...(kind === 'round'
      ? ([
          [t('smallest'), ada(recipients?.smallest)],
          [t('middle'), ada(recipients?.median)],
          [t('largest'), ada(recipients?.largest)],
        ] satisfies [string, ReactNode][])
      : []),
    [t('before', { pot }), ada(before?.lovelace)],
    [t('after', { pot }), ada(after?.lovelace)],
    [
      t('share'),
      share === null
        ? missing
        : format.number(share, {
            style: 'percent',
            maximumSignificantDigits: 2,
          }),
    ],
  ];
  return (
    <section aria-label={t('summary')} className="space-y-space-4">
      <p>{t(`intro.${withdrawalName(withdrawal)}`, { pot })}</p>
      {pot === 'reserves' && (
        <p>
          {card('withdrawal.fromReserves')}
          {withdrawal.test && <> {card('withdrawal.notCounted')}</>}
        </p>
      )}
      <dl
        className={`${raisedPanel} gap-space-4 grid sm:grid-cols-2 lg:grid-cols-3`}
      >
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="type-label text-text-secondary">{label}</dt>
            <dd className="type-body wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      {notPaid && (
        <p>
          {t.rich(notPaid.reason, {
            count: notPaid.payments,
            amount: () => (
              <Money lovelace={notPaid.lovelace} context="signing" />
            ),
          })}
        </p>
      )}
      <p className={note}>{t('balanceNote')}</p>
      {kind === 'round' && <p className={note}>{t('notListed')}</p>}
    </section>
  );
}

function Sources({
  label,
  kind,
}: {
  label: PaymentLabelRecord;
  kind: MirWithdrawalRecord['kind'];
}) {
  const t = useTranslations('mirWithdrawal');
  const card = useProposalCardTranslations();
  const reported = label.purpose === null;
  return (
    <>
      {label.purpose && <p lang="en">{label.purpose}</p>}
      <CatalystFunds entry={{ kind, catalystFunds: label.catalystFunds }} />
      <ul className="space-y-space-2">
        {label.sources.map(({ url, supports }) => {
          const host = siteOf(url);
          const handoff = recordHandoff(url, host);
          return (
            <li key={url}>
              {handoff ? (
                <ExternalLink
                  handoff={handoff}
                  label={
                    reported
                      ? card('withdrawal.report')
                      : `${host}: ${supports}`
                  }
                />
              ) : (
                supports
              )}
            </li>
          );
        })}
      </ul>
      {reported && <p>{card('withdrawal.commissioned')}</p>}
      <p className={note}>
        {card.rich('withdrawal.sourceRead', {
          date: () => <DateValue value={label.readOn} hideEpoch />,
        })}
        <br />
        {t.rich('checked', {
          name: label.reviewer,
          date: () => <DateValue value={label.reviewedOn} hideEpoch />,
        })}
      </p>
    </>
  );
}

function Purpose({
  withdrawal: { kind, notes, transactions },
  label,
}: Labelled) {
  const t = useTranslations('mirWithdrawal');
  const card = useProposalCardTranslations();
  return (
    <Section title={t('purpose')}>
      {label ? (
        <Sources label={label} kind={kind} />
      ) : (
        <>
          <p>{card('withdrawal.noSource')}</p>
          <ReportButton />
        </>
      )}
      {notes.length ? (
        <div className="space-y-space-2">
          <h3 className="type-label">{t('notes')}</h3>
          <ul className="space-y-space-2">
            {notes.map(({ text, transactions: count }) => (
              <li key={text}>
                <code
                  lang="en"
                  translate="no"
                  className="type-body-small wrap-anywhere"
                >
                  {text}
                </code>
                {transactions.length > 1 && (
                  <p className={note}>{t('noteCount', { count })}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className={note}>{t('noNotes')}</p>
      )}
    </Section>
  );
}

function Approval({ withdrawal: { signedBy } }: Part) {
  const t = useTranslations('mirWithdrawal');
  const card = useProposalCardTranslations();
  return (
    <Section title={t('approval')}>
      <p>{t('approved')}</p>
      {signedBy.length ? (
        <>
          <p>{t('signedCount', { count: signedBy.length })}</p>
          <ol className="divide-border-subtle divide-y">
            {signedBy.map(({ key, holder }, index) => (
              <li
                key={key}
                className="py-space-2 gap-x-space-4 flex flex-wrap justify-between"
              >
                <span>
                  {t('key', { number: index + 1 })}{' '}
                  <span className="type-body-small text-text-secondary font-mono">
                    {shortHash(key)}
                  </span>
                </span>
                <span>{t('signed')}</span>
                <span
                  translate={holder ? 'no' : undefined}
                  className={holder ? undefined : 'text-text-secondary'}
                >
                  {holder ?? t('holderUnknown')}
                </span>
              </li>
            ))}
          </ol>
          <p className={note}>{t('holderNote')}</p>
        </>
      ) : (
        <p>{card('withdrawal.notOnRecord')}</p>
      )}
    </Section>
  );
}

function AlsoIn({ id }: { id: string }) {
  const t = useTranslations('mirWithdrawal');
  const card = useProposalCardTranslations();
  const other = parseWithdrawalId(id);
  if (!other) return null;
  return (
    <span className={`${note} block`}>
      {t.rich('alsoIn', {
        entry: card(`withdrawal.names.${withdrawalName(other)}`, {
          epoch: other.epoch,
        }),
        link: (name) => (
          <Link inline href={proposalPath(id)}>
            {name}
          </Link>
        ),
      })}
    </span>
  );
}

function Transactions({ withdrawal: { transactions } }: Part) {
  const t = useTranslations('mirWithdrawal');
  const format = useFormatter();
  const [page, setPage] = useState(1);
  const start = (page - 1) * PAGE_SIZE;
  const paged = transactions.length > PAGE_SIZE;
  return (
    <Section title={t('transactions')}>
      <Table
        caption={t('transactions')}
        scrollRegion={false}
        rows={transactions.slice(start, start + PAGE_SIZE)}
        getRowKey={({ hash }) => hash}
        columns={[
          {
            key: 'transaction',
            header: t('transaction'),
            cell: ({ hash, alsoIn }) => (
              <span>
                <ExplorerLink
                  kind="transaction"
                  id={hash}
                  label={shortHash(hash)}
                />
                {alsoIn && <AlsoIn id={alsoIn} />}
              </span>
            ),
          },
          {
            key: 'date',
            header: t('date'),
            cell: ({ time }) => (
              <DateValue value={time.slice(0, 10)} hideEpoch />
            ),
          },
          {
            key: 'certificates',
            header: t('certificates'),
            align: 'end',
            cell: ({ certificates }) => format.number(certificates),
          },
          {
            key: 'paid',
            header: t('part'),
            align: 'end',
            cell: ({ paid }) => <Money lovelace={paid} context="signing" />,
          },
        ]}
      />
      {paged && (
        <Pagination
          label={t('transactions')}
          page={page}
          pageSize={PAGE_SIZE}
          pageCount={Math.ceil(transactions.length / PAGE_SIZE)}
          onPageChange={setPage}
          compactOnMobile
        />
      )}
      {transactions.length > 1 && <p className={note}>{t('sum')}</p>}
    </Section>
  );
}

/** Everything on record about one payment before governance, in the order of #922. */
export function MirWithdrawalDetails({ withdrawal, label }: Labelled) {
  return (
    // Closed history, so a saved copy never goes out of date.
    <div data-offline-text="" className="space-y-space-7 type-body">
      <Summary withdrawal={withdrawal} />
      <div className="gap-space-6 grid min-w-0 lg:grid-cols-2">
        <Purpose withdrawal={withdrawal} label={label} />
        <Approval withdrawal={withdrawal} />
      </div>
      <Transactions withdrawal={withdrawal} />
    </div>
  );
}
