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
  titles,
  renderControls,
}: {
  group: BatchGroup;
  index: number;
  total: number;
  estimated?: boolean;
  titles: Map<string, string>;
  renderControls?: (action: string) => ReactNode;
}) {
  const t = useTranslations('votingCenter');
  const format = useFormatter();
  const percent = Math.round((group.size / group.maxTxSize) * 100);
  return (
    <section
      className="border-border-subtle rounded-medium flex min-w-0 flex-col gap-3 border p-4"
      data-ballot-transaction={index + 1}
    >
      <h3 className="type-title-sm">
        {t('ballot.transaction', { index: index + 1, total })}
      </h3>
      <div
        role="img"
        aria-label={t('ballot.full', { index: index + 1, percent })}
        className="bg-surface-sunken flex h-4 overflow-hidden rounded-sm"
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
      <ul className="flex min-w-0 flex-col gap-2">
        {group.votes.map((vote) => (
          <li key={vote.action} className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 justify-between gap-3">
              <span className="min-w-0 flex-1 wrap-anywhere">
                {titles.get(vote.action) ?? vote.action}
              </span>
              <strong className="shrink-0 self-start whitespace-nowrap">
                {t(`choice.${vote.choice}`)}
              </strong>
            </div>
            {renderControls?.(vote.action)}
          </li>
        ))}
      </ul>
    </section>
  );
}
