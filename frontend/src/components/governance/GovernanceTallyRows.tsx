'use client';

import { useId } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import type { BodyTally } from '../../../types/governance-tally';
import type { GovernanceTallyRowsProps } from './governanceTally.types';

export function GovernanceTallyRows({
  tally,
  infoAction = false,
  muted = false,
  compact = false,
  stacked = false,
  onRetry,
  checking = false,
}: GovernanceTallyRowsProps) {
  const t = useTranslations('governanceReference.tally');
  const format = useFormatter();
  const labelId = useId();
  // API values are on a 0–100 scale; the locale decides the percent sign.
  const percentage = (value: number) =>
    format.number(value / 100, {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  const threshold = (value: number) =>
    format.number(value / 100, {
      style: 'percent',
      maximumFractionDigits: 2,
    });
  const bodies = tally?.votingBodies;
  if (!bodies?.length) return null;

  function sentence(row: BodyTally | undefined, committee: boolean) {
    let suffix = t('thresholdUnavailable');
    if (infoAction) suffix = t('infoThreshold');
    else if (row?.threshold !== null && row?.threshold !== undefined)
      suffix = t('threshold', { value: threshold(row.threshold) });
    const available =
      row?.yesPercentage !== null &&
      row?.yesPercentage !== undefined &&
      row.noPercentage !== null &&
      row.noPercentage !== undefined &&
      (!committee ||
        (row.membersSeated !== null &&
          row.membersSeated !== undefined &&
          row.seatedYes !== null &&
          row.seatedYes !== undefined &&
          row.seatedNo !== null &&
          row.seatedNo !== undefined &&
          row.seatedAbstain !== null &&
          row.seatedAbstain !== undefined));
    if (!available)
      return {
        text: `${t('unavailable')} · ${suffix}`,
        bar: false,
        unavailable: true,
      };
    let figures = t('percentages', {
      yes: percentage(row.yesPercentage!),
      no: percentage(row.noPercentage!),
    });
    if (committee) {
      figures = t('members', {
        yes: row.seatedYes!,
        seated: row.membersSeated!,
        no: row.seatedNo!,
      });
      if (row.seatedAbstain! > 0)
        figures += ` · ${t('abstained', { count: row.seatedAbstain! })}`;
    }
    // A zero denominator has no segment to draw, so no empty track either.
    const bar = row.yesPercentage! > 0 || row.noPercentage! > 0;
    return {
      text: compact ? figures : `${figures} · ${suffix}`,
      bar,
      unavailable: false,
    };
  }

  // One result per body drives both the rows and the retry offer, so a
  // bootstrap DRep row (never counted, nothing to recover) offers no retry.
  const results = bodies.map((body) => {
    const row = tally.tallies?.find((entry) => entry.body === body);
    const result =
      body === 'drep' && tally.bootstrapPhase === true
        ? { text: t('bootstrap'), bar: false, unavailable: false }
        : sentence(row, body === 'committee');
    return { body, row, result };
  });

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col gap-3"
    >
      <p
        id={labelId}
        className={
          compact ? 'sr-only' : 'type-caption-strong text-text-secondary'
        }
      >
        {t(tally.tallyState ?? 'unknown')}
      </p>
      <ul
        className={
          compact
            ? 'm-0 flex min-w-0 list-none flex-wrap gap-x-4 gap-y-1 p-0'
            : 'm-0 flex min-w-0 list-none flex-col gap-3 p-0'
        }
      >
        {results.map(({ body, row, result }) => {
          return (
            <li
              key={body}
              className={
                compact
                  ? 'flex min-w-0 flex-wrap gap-x-2 gap-y-1'
                  : stacked
                    ? 'grid min-w-0 gap-y-1'
                    : 'grid min-w-0 gap-x-4 gap-y-1 md:grid-cols-[10rem_minmax(0,1fr)]'
              }
            >
              <span className="type-caption-strong text-text-primary">
                {t(`body.${body}`)}
              </span>
              <div className="flex min-w-0 flex-col gap-2">
                <p className="type-caption text-text-secondary wrap-anywhere">
                  {result.text}
                </p>
                {!compact && result.bar && row ? (
                  <TallyBar row={row} infoAction={infoAction} muted={muted} />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {onRetry && results.some(({ result }) => result.unavailable) ? (
        <Button variant="secondary" disabled={checking} onClick={onRetry}>
          {t(checking ? 'checking' : 'retry')}
        </Button>
      ) : null}
    </div>
  );
}

function TallyBar({
  row,
  infoAction,
  muted,
}: {
  row: BodyTally;
  infoAction: boolean;
  muted: boolean;
}) {
  const yes = row.yesPercentage!;
  const no = row.noPercentage!;
  const both = yes > 0 && no > 0;
  // The 2px gap belongs inside the track; clamp only geometry, never the figures.
  const yesWidth = both
    ? `clamp(4px, calc((100% - 2px) * ${yes / 100}), calc(100% - 6px))`
    : '100%';
  return (
    <div
      data-tally-bar=""
      aria-hidden="true"
      className="relative flex h-2 w-full min-w-0 gap-0.5"
    >
      {yes > 0 ? (
        <span
          data-tally-segment="yes"
          className={
            muted
              ? 'bg-border-subtle h-full shrink-0 rounded-full'
              : 'bg-status-success h-full shrink-0 rounded-full'
          }
          style={{ width: yesWidth }}
        />
      ) : null}
      {no > 0 ? (
        <span
          data-tally-segment="no"
          className={
            muted
              ? 'border-border-subtle h-full min-w-0 flex-1 rounded-full border'
              : 'bg-status-danger h-full min-w-0 flex-1 rounded-full'
          }
        />
      ) : null}
      {!infoAction && row.threshold !== null && row.threshold !== undefined ? (
        <span
          data-tally-threshold=""
          className="border-text-primary absolute -top-1 bottom-[-4px] w-0 border-s-2"
          style={{
            insetInlineStart: `clamp(0px, calc(${row.threshold}% - 1px), calc(100% - 2px))`,
          }}
        />
      ) : null}
    </div>
  );
}
