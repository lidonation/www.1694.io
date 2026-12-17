'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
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
  review,
}: {
  group: BatchGroup;
  index: number;
  total: number;
  estimated?: boolean;
  editable?: boolean;
  titles: Map<string, string>;
  renderControls?: (action: string, index: number) => ReactNode;
  review?: { details: ReactNode; confirmed: boolean };
}) {
  const t = useTranslations('votingCenter');
  const format = useFormatter();
  const percent = Math.round((group.size / group.maxTxSize) * 100);
  const confirmed = review?.confirmed === true;
  return (
    <section
      className="border-border-subtle rounded-medium flex min-w-0 flex-col gap-3 border p-4"
      data-ballot-transaction={index + 1}
      data-batch-group={review ? index + 1 : undefined}
    >
      <h3 className="type-title-sm">
        {t('ballot.transaction', { index: index + 1, total })}
      </h3>
      {review?.details}
      <div
        role="img"
        aria-label={t('ballot.full', {
          index: index + 1,
          percent: confirmed ? 0 : percent,
        })}
        className={`bg-surface-sunken flex overflow-hidden rounded-sm ${review ? 'h-2' : 'h-4'}`}
      >
        <span
          className={`ballot-overhead bg-border-subtle shrink-0 ${confirmed ? 'ballot-overhead-drained' : ''}`}
          style={{
            width: `${(group.overheadBytes / group.maxTxSize) * 100}%`,
          }}
        />
        {group.votes.map((vote, i) => (
          <span
            key={vote.action}
            className={`${colors[vote.choice]} shrink-0 ${confirmed ? 'ballot-segment-drained' : ''}`}
            style={{
              width: `${(group.voteBytes[i] / group.maxTxSize) * 100}%`,
              ...({ '--vote-index': i } as CSSProperties),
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
          review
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
                : review
                  ? 'min-w-0 py-2.5 last:pb-0'
                  : 'flex min-w-0 flex-col gap-2'
            }
          >
            <div
              className={`flex min-w-0 justify-between gap-3 ${review?.confirmed ? 'ballot-vote-confirmed text-status-success' : ''}`}
              style={
                review?.confirmed
                  ? ({ '--vote-index': i } as CSSProperties)
                  : undefined
              }
            >
              <span className="min-w-0 flex-1 wrap-anywhere">
                {titles.get(vote.action) ?? vote.action}
              </span>
              {!editable && (
                <strong className="flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap">
                  {review?.confirmed && (
                    <span className="ballot-vote-check inline-flex">
                      <Icon name="check" size={16} />
                    </span>
                  )}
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
