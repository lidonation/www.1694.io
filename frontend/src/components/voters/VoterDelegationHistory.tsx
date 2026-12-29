'use client';
import { DateValue } from '@/components/formatting/Values';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { Table, type TableColumn } from '@/components/ui/Table';
import { StatePanel } from '@/components/ui/StatePanel';
import type { VoterData } from '../../../types/api';
import { VoterTarget } from './VoterTarget';
import { ActivityDRepIdentity } from '@/components/timeline/ActivityHandleIdentity';
import {
  automaticTarget,
  isNeverDelegated,
  shortenVoterId,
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
  const { link } = useExternalLinks();
  const explorer = link('transaction').destination;
  const rows = voterData.delegationHistory;
  const columns: TableColumn<VoterHistoryRow>[] = [
    {
      key: 'target',
      header: t('drep'),
      width: '38%',
      cell: (row) => (
        <div className="gap-space-2 flex flex-wrap items-center">
          {row.drep_id && !automaticTarget(row.drep_id) ? (
            <ActivityDRepIdentity
              id={row.drep_id}
              name={row.drep_name}
              fallback=""
              rowKey={row.event_id ?? row.tx_hash ?? row.drep_id}
            />
          ) : (
            <VoterTarget row={row} />
          )}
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
      cell: (row) =>
        row.timestamp ? (
          <DateValue value={row.timestamp} epoch={row.delegation_epoch} />
        ) : (
          t('unavailable')
        ),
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
          <ExplorerLink
            kind="transaction"
            id={row.tx_hash}
            label={t('transactionLabel', {
              hash: `${shortenVoterId(row.tx_hash)} (${row.tx_hash})`,
            })}
          >
            <span className="font-mono wrap-anywhere">
              {shortenVoterId(row.tx_hash)}
            </span>
          </ExplorerLink>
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
          // The enclosing history section is already this landmark.
          scrollRegion={false}
          columns={columns}
          rows={rows}
          getRowKey={(row) =>
            row.event_id ??
            `${row.tx_hash ?? 'snapshot'}:${row.drep_id}:${row.delegation_epoch ?? ''}`
          }
        />
        <p className="type-caption text-text-secondary mt-space-3">
          {t('explorerNote', { explorer })}
        </p>
      </>
    );
  return (
    <section aria-labelledby="voter-history" className="min-w-0">
      <h3 id="voter-history" className="type-title-md mb-space-4">
        {t('history')}
      </h3>
      {content}
    </section>
  );
}
