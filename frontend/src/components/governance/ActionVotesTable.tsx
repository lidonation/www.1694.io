'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { Table, type TableColumn } from '@/components/ui/Table';
import { DateValue } from '@/components/formatting/Values';
import { cx, focusRing } from '@/components/ui/classes';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import english from '../../../messages/governance-action-votes.en.json';
import type { GovernanceActionVote } from '@/services/requests/governanceActions.contract';
import type { VoterBody } from '@/lib/actionVoters';
import { profileTabPath } from '@/lib/profileTabs';

import { useVoterColumns } from './ActionVoterTable';

function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return ['https:', 'http:', 'ipfs:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function ActionVotesTable({
  actionId,
  body,
  rows,
}: {
  actionId: string;
  body: VoterBody;
  rows: GovernanceActionVote[];
}) {
  const t = useFeatureTranslations('governanceActionVotes', english);
  const shared = useTranslations('governanceActionVoters');

  const base = useVoterColumns(body, t('script'));
  const columns: TableColumn<GovernanceActionVote>[] = base.map((column) => {
    let width: string | undefined;
    if (column.key === 'voter') width = body === 'committee' ? '34%' : '30%';
    if (column.key === 'power') width = '20%';
    let alignment = column.key === 'voter' ? undefined : 'items-start';
    if (column.align === 'end') alignment = 'items-end';
    return {
      ...column,
      width,
      cell: (row) => (
        <div
          className={cx(
            'gap-space-1 flex min-w-0 flex-col lg:[&_[data-voter]>a]:truncate lg:[&_[data-voter]>span]:truncate',
            alignment,
          )}
        >
          {column.cell(row)}
          {column.key === 'vote' && row.replacedVote && (
            <span className="type-caption text-text-secondary">
              {row.replacedVote.epoch === null
                ? t('changedUnknown', {
                    vote: shared(`vote.${row.replacedVote.vote}`),
                  })
                : t('changed', {
                    vote: shared(`vote.${row.replacedVote.vote}`),
                    epoch: row.replacedVote.epoch,
                  })}
            </span>
          )}
          {column.key === 'voted' && row.date && (
            <span className="type-caption text-text-secondary">
              <DateValue value={row.date} hideEpoch />
            </span>
          )}
        </div>
      ),
    };
  });
  columns.push({
    key: 'rationale',
    header: t('rationale'),
    cell: (row) => {
      const url = row.rationale && safeExternalUrl(row.rationale.url);
      if (!url)
        return (
          <span aria-label={t('noRationale')} role="img">
            —
          </span>
        );
      const className = cx(
        'text-action-primary rounded-small underline underline-offset-4',
        focusRing,
      );
      return body === 'dreps' ? (
        <Link
          className={className}
          href={`${profileTabPath(row.voterId, 'votes')}?action=${encodeURIComponent(actionId)}`}
          prefetch={false}
        >
          {t('readRationale')}
        </Link>
      ) : (
        <a
          className={className}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('externalRationale')}
        </a>
      );
    },
  });
  const [voter, ...facts] = columns;
  return (
    <Table
      caption={shared('caption', { body })}
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.voterId}
      tableFrom="lg"
      cardColumns={2}
      renderCard={(row) => (
        <div className="gap-space-4 flex min-w-0 flex-col [&_[data-voter]>a]:line-clamp-2 [&_[data-voter]>span]:line-clamp-2">
          {voter.cell(row)}
          <dl className="gap-space-3 grid grid-cols-2">
            {facts.map((column) => (
              <div
                key={column.key}
                className="gap-space-1 flex min-w-0 flex-col lg:[&_[data-voter]>a]:truncate lg:[&_[data-voter]>span]:truncate"
              >
                <dt className="type-caption-strong text-text-secondary">
                  {column.header}
                </dt>
                <dd
                  className={cx('type-body-small', column.mono && 'font-mono')}
                >
                  {column.cell(row)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    />
  );
}
