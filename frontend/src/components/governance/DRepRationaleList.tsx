'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { DateValue } from '@/components/formatting/Values';
import { Pagination } from '@/components/ui/Pagination';
import { Link } from '@/components/ui/Link';
import type { RationaleVote, RationalesRead } from '@/lib/actionVoters';
import { rationaleFileUrl } from '@/lib/governanceReference';
import { Voter } from './ActionVoterTable';
import { VoteBadge } from './VoteBadge';
import { VoteRationale } from './VoteRationale';

export const RATIONALES_PAGE_SIZE = 24;

function RationaleItem({
  row,
  position,
}: {
  row: RationaleVote;
  position: number;
}) {
  const t = useTranslations('governanceActionVoters');
  const reference = useTranslations('governanceReference');
  const { rationale } = row;
  const url = rationaleFileUrl(rationale.url);
  return (
    <li className="gap-space-3 border-border-subtle pb-space-4 flex min-w-0 flex-col border-b last:border-b-0">
      <div className="gap-space-3 flex min-w-0 flex-wrap items-start justify-between">
        <div className="gap-space-3 flex min-w-0 items-start">
          <span className="type-caption text-text-secondary pt-space-1 font-mono tabular-nums">
            #{t('rationaleOrder', { position })}
          </span>
          <Voter body="dreps" row={row} />
        </div>
        <div className="gap-space-2 flex flex-wrap items-center">
          <VoteBadge vote={row.vote} />
          <span className="type-caption text-text-secondary">
            {row.date ? (
              <DateValue value={row.date} hideEpoch />
            ) : row.epoch !== null ? (
              t('epoch', { epoch: row.epoch })
            ) : (
              t('epochUnknown')
            )}
          </span>
        </div>
      </div>
      {rationale.hash ? (
        <VoteRationale
          anchor={{ url: rationale.url, hash: rationale.hash }}
          fileUrl={url}
        />
      ) : url ? (
        <Link href={url} external>
          {reference('openRationaleFile')}
        </Link>
      ) : (
        <p className="type-body-small text-text-secondary">
          {reference('rationaleFailed')}
        </p>
      )}
    </li>
  );
}

/** DRep rationales on one action, in the order the votes were submitted. */
export function DRepRationaleList({ read }: { read: RationalesRead }) {
  const t = useTranslations('governanceActionVoters');
  const [page, setPage] = useState(1);
  if (read.kind === 'unavailable')
    return (
      <p className="type-body-small text-text-secondary">
        {t('rationalesUnavailable')}
      </p>
    );
  const { rows, truncated } = read;
  if (!rows.length)
    return (
      <div className="gap-space-1 flex flex-col">
        <p className="type-body-strong">{t('noRationales')}</p>
        <p className="type-body-small text-text-secondary">
          {t('noRationalesHelp')}
        </p>
      </div>
    );
  const pageCount = Math.ceil(rows.length / RATIONALES_PAGE_SIZE);
  // A refresh can shorten the list: never stay on a page that no longer exists.
  const current = Math.min(page, pageCount);
  const start = (current - 1) * RATIONALES_PAGE_SIZE;
  return (
    <div className="gap-space-4 flex min-w-0 flex-col">
      <p className="type-body-small text-text-secondary">
        {t('rationalesOrder', { count: rows.length })}
        {truncated && ` ${t('rationalesTruncated')}`}
      </p>
      <ol className="gap-space-4 flex min-w-0 flex-col">
        {rows.slice(start, start + RATIONALES_PAGE_SIZE).map((row, index) => (
          <RationaleItem
            key={row.voterId}
            row={row}
            position={start + index + 1}
          />
        ))}
      </ol>
      {pageCount > 1 && (
        <Pagination
          label={t('rationalePages')}
          page={current}
          pageCount={pageCount}
          pageSize={RATIONALES_PAGE_SIZE}
          onPageChange={setPage}
          compactOnMobile
        />
      )}
    </div>
  );
}
