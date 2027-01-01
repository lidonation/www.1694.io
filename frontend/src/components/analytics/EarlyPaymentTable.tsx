'use client';

import { useState, type ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { PaidDates } from '@/components/budget/PaidDates';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ExplorerLink, ExternalLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { Table } from '@/components/ui/Table';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { recordHandoff, siteOf } from '@/lib/external/recordHandoff';
import { proposalPath } from '@/lib/proposalDetail';
import { CatalystFunds } from './CatalystFunds';
import { shortHash } from './donationFormat';
import type { EarlyPayment, LabelledEntry } from './earlyTreasury.types';

const PAGE_SIZE = 25;
/** October 2021. We show the report on it and no purpose of ours (#922, R3). */
const REPORTED_PAYMENT = 'mir-reserves-298-transfer';

const isReported = ({ id, purposeConfirmed, sources }: LabelledEntry) =>
  id === REPORTED_PAYMENT && !purposeConfirmed && sources.length > 0;

function lineKind({ id, kind }: EarlyPayment) {
  if (id.startsWith('mir-reserves-')) return 'reserves';
  return kind === 'transfer' ? 'transfer' : 'small';
}

function useEntryName() {
  const t = useTranslations('earlyTreasury.names');
  return (entry: EarlyPayment) => t(lineKind(entry), { epoch: entry.epoch });
}

/** The page of a withdrawal. Only the Mainnet ones are on record (#937). */
function WithdrawalLink({
  id,
  label,
  children,
}: {
  id: string;
  label?: string;
  children: ReactNode;
}) {
  if (CONFIGURED_NETWORK !== 'mainnet') return children;
  return (
    <Link inline href={proposalPath(id)} aria-label={label}>
      {children}
    </Link>
  );
}

function TransactionLink({
  hash,
  entry,
  all,
}: {
  hash: string;
  entry: EarlyPayment;
  all: readonly EarlyPayment[];
}) {
  const t = useTranslations('earlyTreasury');
  const name = useEntryName();
  const short = shortHash(hash);
  const others = all.filter(
    ({ id, transactions }) =>
      id !== entry.id && transactions.some((tx) => tx.hash === hash),
  );
  return (
    <>
      <ExplorerLink
        kind="transaction"
        id={hash}
        label={t('transaction', { hash: short })}
      >
        <span className="font-mono">{short}</span>
      </ExplorerLink>
      {others.map((other) => (
        <span key={other.id} className="type-caption text-text-secondary block">
          {t.rich('alsoIn', {
            entry: name(other),
            link: (entry) => (
              <WithdrawalLink id={other.id}>{entry}</WithdrawalLink>
            ),
          })}
        </span>
      ))}
    </>
  );
}

function Transactions({
  entry,
  all,
}: {
  entry: EarlyPayment;
  all: readonly EarlyPayment[];
}) {
  const t = useTranslations('earlyTreasury');
  const name = useEntryName();
  const [page, setPage] = useState(1);
  const { transactions } = entry;
  if (transactions.length === 1)
    return (
      <TransactionLink hash={transactions[0].hash} entry={entry} all={all} />
    );
  const title = t('transactionsOf', { entry: name(entry) });
  const count = t('transactionCount', { count: transactions.length });
  const start = (page - 1) * PAGE_SIZE;
  return (
    <Modal
      title={title}
      onOpenChange={() => setPage(1)}
      trigger={
        <Button variant="secondary" aria-label={`${count}. ${title}`}>
          {count}
        </Button>
      }
    >
      <div className="space-y-space-4">
        <ol start={start + 1} className="divide-border-subtle divide-y">
          {transactions.slice(start, start + PAGE_SIZE).map(({ hash, at }) => (
            <li
              key={hash}
              className="py-space-2 gap-x-space-4 type-body-small flex flex-wrap justify-between"
            >
              <span>
                <TransactionLink hash={hash} entry={entry} all={all} />
              </span>
              <DateValue value={at} hideEpoch />
            </li>
          ))}
        </ol>
        {transactions.length > PAGE_SIZE && (
          <Pagination
            label={title}
            page={page}
            pageSize={PAGE_SIZE}
            pageCount={Math.ceil(transactions.length / PAGE_SIZE)}
            onPageChange={setPage}
            compactOnMobile
          />
        )}
      </div>
    </Modal>
  );
}

interface StatedPurposeProps {
  entry: LabelledEntry;
  /** Names the link to the withdrawal's page. Without it, the purpose is plain text. */
  linkLabel?: string;
}

function PurposeText({ entry, linkLabel }: StatedPurposeProps) {
  const t = useTranslations('earlyTreasury');
  if (isReported(entry)) return <span>{t('seeReport')}</span>;
  if (!entry.purposeConfirmed)
    return (
      <Badge kind="neutral" outlined mark="ring">
        {t('unconfirmed')}
      </Badge>
    );
  // The badge of a test already says what it was for.
  if (entry.test) return null;
  // Purposes are stored in English only.
  return (
    <span lang="en" className="font-semibold">
      {linkLabel ? (
        <WithdrawalLink id={entry.id} label={linkLabel}>
          {entry.purpose}
        </WithdrawalLink>
      ) : (
        entry.purpose
      )}
    </span>
  );
}

export function StatedPurpose({ entry, linkLabel }: StatedPurposeProps) {
  const t = useTranslations('earlyTreasury');
  return (
    <>
      {entry.test && <Badge kind="neutral">{t('test')}</Badge>}
      <PurposeText entry={entry} linkLabel={linkLabel} />
    </>
  );
}

function Purpose({ entry }: { entry: EarlyPayment }) {
  const t = useTranslations('earlyTreasury');
  const { recipients: count, test } = entry;
  const name = useEntryName();
  const kind = lineKind(entry);
  const what = t(kind === 'reserves' ? 'what.payments' : `what.${kind}`, {
    count,
  });
  const purposeIsLink = entry.purposeConfirmed && !test;
  return (
    <div className="gap-space-1 flex flex-col items-start">
      <StatedPurpose
        entry={entry}
        linkLabel={`${entry.purpose}. ${name(entry)}`}
      />
      <CatalystFunds entry={entry} />
      <span className="text-text-secondary">
        {purposeIsLink ? (
          what
        ) : (
          <WithdrawalLink id={entry.id} label={`${what}. ${name(entry)}`}>
            {what}
          </WithdrawalLink>
        )}
      </span>
    </div>
  );
}

export function Sources({ entry }: { entry: LabelledEntry }) {
  const t = useTranslations('earlyTreasury');
  if (!entry.sources.length)
    return <span className="text-text-secondary">{t('noSource')}</span>;
  const reported = isReported(entry);
  return (
    <div className="gap-space-1 flex flex-col items-start">
      {entry.sources.map(({ url, supports }) => {
        const destination = siteOf(url);
        const handoff = recordHandoff(url, destination);
        if (!handoff) return <span key={url}>{supports}</span>;
        return (
          <ExternalLink
            key={url}
            handoff={handoff}
            label={reported ? t('report') : `${destination}: ${supports}`}
          >
            <span className="min-w-0 wrap-anywhere">
              {reported ? t('report') : destination}
            </span>
          </ExternalLink>
        );
      })}
      {reported && (
        <span className="text-text-secondary">{t('commissioned')}</span>
      )}
    </div>
  );
}

/** `all` has the entries of both pots, because one transaction can be in two of them. */
export function EarlyPaymentTable({
  caption,
  entries,
  all,
}: {
  caption: string;
  entries: EarlyPayment[];
  all: readonly EarlyPayment[];
}) {
  const t = useTranslations('earlyTreasury');
  const values = useTranslations('valueFormatting');
  const format = useFormatter();
  return (
    <Table
      caption={caption}
      tableFrom="lg"
      fullHeight
      rows={entries}
      getRowKey={({ id }) => id}
      columns={[
        {
          key: 'date',
          header: t('columns.date'),
          width: '15%',
          cell: ({ firstPaidAt, lastPaidAt, epoch }) => (
            <>
              <PaidDates first={firstPaidAt} last={lastPaidAt} />
              <span className="text-text-secondary block">
                {values('epoch', { epoch })}
              </span>
            </>
          ),
        },
        {
          key: 'purpose',
          header: t('columns.purpose'),
          width: '25%',
          cell: (entry) => <Purpose entry={entry} />,
        },
        {
          key: 'paid',
          header: t('columns.paid'),
          align: 'end',
          width: '15%',
          cell: ({ paid }) => <Money lovelace={paid} />,
        },
        {
          key: 'recipients',
          header: t('columns.recipients'),
          align: 'end',
          width: '10%',
          cell: ({ recipients }) => format.number(recipients),
        },
        {
          key: 'transactions',
          header: t('columns.transactions'),
          width: '18%',
          cell: (entry) => <Transactions entry={entry} all={all} />,
        },
        {
          key: 'source',
          header: t('columns.source'),
          width: '17%',
          cell: (entry) => <Sources entry={entry} />,
        },
      ]}
    />
  );
}
