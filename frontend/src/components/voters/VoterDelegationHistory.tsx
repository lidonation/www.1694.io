'use client';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { Table, type TableColumn } from '@/components/ui/Table';
import { StatePanel } from '@/components/ui/StatePanel';
import { transactionExplorerUrl } from '@/constants/urls';
import type { VoterData } from '../../../types/api';
import { VoterTarget } from './VoterTarget';
import {
  isNeverDelegated,
  shortenVoterId,
  voterDate,
  type VoterHistoryRow,
} from './voterPresentation';

export default function VoterDelegationHistory({
  voterData,
  onRetry,
  fetching,
}: {
  voterData: VoterData;
  onRetry?: () => void;
  fetching?: boolean;
}) {
  const t = useTranslations('voter');
  const locale = useLocale();
  const rows = voterData.delegationHistory;
  const columns: TableColumn<VoterHistoryRow>[] = [
    {
      key: 'target',
      header: t('drep'),
      width: '38%',
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <VoterTarget row={row} />
          {row.is_current === true && (
            <Badge kind="success">{t('current')}</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'date',
      header: t('date'),
      width: '27%',
      cell: (row) => voterDate(row.timestamp, locale) ?? t('unavailable'),
    },
    {
      key: 'epoch',
      header: t('epochLabel'),
      mono: true,
      width: '12%',
      cell: (row) => row.delegation_epoch ?? t('unavailable'),
    },
    {
      key: 'transaction',
      header: t('transaction'),
      width: '23%',
      cell: (row) =>
        row.tx_hash ? (
          <Link
            external
            href={transactionExplorerUrl(row.tx_hash)}
            aria-label={t('transactionLabel', {
              hash: `${shortenVoterId(row.tx_hash)} (${row.tx_hash})`,
            })}
          >
            <span className="font-mono wrap-anywhere">
              {shortenVoterId(row.tx_hash)}
            </span>
          </Link>
        ) : (
          t('unavailable')
        ),
    },
  ];
  let content;
  if (voterData.history_available === false)
    content = (
      <StatePanel
        title={t('historyFailed')}
        actions={
          onRetry
            ? [{ children: t('retry'), onClick: onRetry, pending: fetching }]
            : []
        }
      >
        {t('loadFailedBody')}
      </StatePanel>
    );
  else if (rows.length === 0)
    content = (
      <StatePanel
        title={
          isNeverDelegated(voterData) ? t('neverDelegated') : t('noHistory')
        }
      >
        {t('noHistoryBody')}
      </StatePanel>
    );
  else
    content = (
      <>
        <Table
          caption={t('history')}
          columns={columns}
          rows={rows}
          getRowKey={(row) =>
            row.event_id ??
            `${row.tx_hash ?? 'snapshot'}:${row.drep_id}:${row.delegation_epoch ?? ''}`
          }
        />
        <p className="type-caption text-text-secondary mt-3">
          {t('explorerNote')}
        </p>
      </>
    );
  return (
    <section aria-labelledby="voter-history" className="min-w-0">
      <h3 id="voter-history" className="type-title-md mb-4">
        {t('history')}
      </h3>
      {content}
    </section>
  );
}
