'use client';

import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import type { BatchGroup } from '@/services/requests/votingCenterBatch';
import './ballot.css';

const colors = {
  yes: 'bg-status-success',
  no: 'bg-status-danger',
  abstain: 'bg-text-secondary',
};
export function BallotTransaction({
  group,
  index,
  total,
  estimated = false,
  editable = false,
  titles,
  renderControls,
  details,
}: {
  group: BatchGroup;
  index: number;
  total: number;
  estimated?: boolean;
  editable?: boolean;
  titles: Map<string, string>;
  renderControls?: (action: string, index: number) => ReactNode;
  /** Set while reviewing a built transaction: its fee and outcome. */
  details?: ReactNode;
}) {
  const t = useTranslations('votingCenter');
  const format = useFormatter();
  const percent = Math.round((group.size / group.maxTxSize) * 100);
  return (
    <section
      className="border-border-subtle rounded-medium flex min-w-0 flex-col gap-3 border p-4"
      data-ballot-transaction={index + 1}
      data-batch-group={details ? index + 1 : undefined}
    >
      <h3 className="type-title-sm">
        {t('ballot.transaction', { index: index + 1, total })}
      </h3>
      {details}
      <div
        role="img"
        aria-label={t('ballot.full', {
          index: index + 1,
          percent,
        })}
        className={`bg-surface-sunken flex overflow-hidden rounded-sm ${details ? 'h-2' : 'h-4'}`}
      >
        <span
          className="ballot-overhead bg-border-subtle shrink-0"
          style={{
            width: `${(group.overheadBytes / group.maxTxSize) * 100}%`,
          }}
        />
        {group.votes.map((vote, i) => (
          <span
            key={vote.action}
            className={`${colors[vote.choice]} shrink-0`}
            style={{
              width: `${(group.voteBytes[i] / group.maxTxSize) * 100}%`,
            }}
          />
        ))}
      </div>
      <p className="type-caption text-text-secondary">
        {t(estimated ? 'ballot.estimatedSize' : 'ballot.size', {
          count: group.votes.length,
          size: format.number(group.size),
          limit: format.number(group.maxTxSize),
          percent,
        })}
      </p>
      <ul
        className={
          details
            ? 'divide-border-subtle divide-y'
            : 'flex min-w-0 flex-col gap-2'
        }
      >
        {group.votes.map((vote, i) => (
          <li
            key={vote.action}
            className={
              editable
                ? 'border-border-subtle flex flex-wrap items-center justify-between gap-3 border-t py-3 [&>div:first-child]:flex-[1_1_16rem]'
                : details
                  ? 'min-w-0 py-2.5 last:pb-0'
                  : 'flex min-w-0 flex-col gap-2'
            }
          >
            <div className="flex min-w-0 justify-between gap-3">
              <span className="min-w-0 flex-1 wrap-anywhere">
                {titles.get(vote.action) ?? vote.action}
              </span>
              {!editable && (
                <strong className="flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap">
                  {t(`choice.${vote.choice}`)}
                </strong>
              )}
            </div>
            {renderControls?.(vote.action, i)}
          </li>
        ))}
      </ul>
    </section>
  );
}
