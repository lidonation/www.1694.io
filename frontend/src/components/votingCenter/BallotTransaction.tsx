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
      className="border-border-subtle rounded-medium gap-space-3 p-space-4 flex min-w-0 flex-col border"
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
        className={`bg-surface-sunken rounded-small flex overflow-hidden ${details ? 'h-2' : 'h-4'}`}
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
            : 'gap-space-2 flex min-w-0 flex-col'
        }
      >
        {group.votes.map((vote, i) => (
          <li
            key={vote.action}
            className={
              editable
                ? 'border-border-subtle gap-space-3 py-space-3 flex flex-wrap items-center justify-between border-t [&>div:first-child]:flex-[1_1_16rem]'
                : details
                  ? 'py-space-3 min-w-0 last:pb-0'
                  : 'gap-space-2 flex min-w-0 flex-col'
            }
          >
            <div className="gap-space-3 flex min-w-0 justify-between">
              <span className="min-w-0 flex-1 wrap-anywhere">
                {titles.get(vote.action) ?? vote.action}
              </span>
              {!editable && (
                <strong className="gap-space-2 flex shrink-0 items-center self-start whitespace-nowrap">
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
