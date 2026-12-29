'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import type { BodyTally } from '../../../types/governance-tally';
import type { GovernanceTallyRowsProps } from './governanceTally.types';
import { displayThreshold } from '@/lib/governanceThreshold';
import {
  tallyPercent,
  thresholdPercent,
} from '../../../../packages/og-kit/src/format';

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
  const locale = useLocale();
  const labelId = useId();
  // API values are on a 0–100 scale; the locale decides the percent sign.
  // Shared with the OG images (#803), so a preview reads like the page.
  const percentage = (value: number) => tallyPercent(value, locale);
  const threshold = (value: number) => thresholdPercent(value, locale);
  const bodies = tally?.votingBodies;
  if (!bodies?.length) return null;

  function sentence(row: BodyTally | undefined, committee: boolean) {
    let suffix = t('thresholdUnavailable');
    const line = displayThreshold(row);
    const basis = constitutionalBasis(row);
    if (infoAction && basis && line !== null)
      suffix = t(`infoRule.${basis}`, {
        value: threshold(line),
      });
    else if (infoAction) suffix = t('infoThreshold');
    else if (line !== null) suffix = t('threshold', { value: threshold(line) });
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
    const yes = percentage(row.yesPercentage!);
    const no = percentage(row.noPercentage!);
    const explicit = explicitNoShare(row);
    let figures =
      explicit === null
        ? t('percentages', { yes, no })
        : t('percentagesExplicit', {
            yes,
            no,
            explicit: percentage(explicit),
          });
    if (committee) {
      const notVoted = row.seatedNotVoted;
      figures =
        notVoted !== null && notVoted !== undefined && notVoted > 0
          ? t('membersExplicit', {
              yes: row.seatedYes!,
              seated: row.membersSeated!,
              no: row.seatedNo!,
              explicit: Math.max(row.seatedNo! - notVoted, 0),
            })
          : t('members', {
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

  // Ballots actually cast. Committee rows use seated members when the
  // partition is known, so the counts add up to the seats.
  function castCounts(row: BodyTally) {
    const notVoted = row.seatedNotVoted;
    if (
      row.body === 'committee' &&
      notVoted !== null &&
      notVoted !== undefined &&
      row.seatedYes !== null &&
      row.seatedNo !== null &&
      row.seatedAbstain !== null
    ) {
      const counts = t('votes', {
        yes: row.seatedYes,
        no: Math.max(row.seatedNo - notVoted, 0),
        abstain: row.seatedAbstain,
      });
      return notVoted > 0
        ? `${counts} · ${t('didNotVote', { count: notVoted })}`
        : counts;
    }
    return t('votes', { yes: row.yes, no: row.no, abstain: row.abstain });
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

  let rowLayout =
    'grid min-w-0 gap-x-space-4 gap-y-space-1 md:grid-cols-[10rem_minmax(0,1fr)]';
  if (stacked) rowLayout = 'grid min-w-0 gap-y-space-1';
  if (compact) rowLayout = 'flex min-w-0 flex-wrap gap-x-space-2 gap-y-space-1';
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="gap-space-3 flex min-w-0 flex-col"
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
            ? 'gap-x-space-4 gap-y-space-1 m-0 flex min-w-0 list-none flex-wrap p-0'
            : 'gap-space-3 m-0 flex min-w-0 list-none flex-col p-0'
        }
      >
        {results.map(({ body, row, result }) => {
          return (
            <li key={body} className={rowLayout}>
              <span className="type-caption-strong text-text-primary">
                {t(`body.${body}`)}
              </span>
              <div className="gap-space-2 flex min-w-0 flex-col">
                <p className="type-caption text-text-secondary wrap-anywhere">
                  {result.text}
                </p>
                {!compact && result.bar && row ? (
                  <TallyBar row={row} infoAction={infoAction} muted={muted} />
                ) : null}
                {!compact && row ? (
                  <p
                    data-tally-counts=""
                    className="type-caption text-text-secondary wrap-anywhere"
                  >
                    {castCounts(row)}
                  </p>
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

/**
 * The part of the No share held by cast No ballots, or null when there is no
 * split worth showing: an older payload without it, or a remainder that
 * would round away at one decimal. Text and bar both read this one answer.
 */
function explicitNoShare(row: BodyTally): number | null {
  const no = row.noPercentage;
  const explicit = row.explicitNoPercentage;
  if (no === null || explicit === null || explicit === undefined) return null;
  const cast = Math.min(Math.max(explicit, 0), no);
  return no - cast < 0.05 ? null : cast;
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
  const line = displayThreshold(row);
  // Solid red is No ballots actually cast; the paler rest of the No share is
  // stake or seats that did not vote, or default and automatic No. A muted
  // bar and a row without a split keep one No segment.
  const explicit = muted ? no : (explicitNoShare(row) ?? no);
  const segments = [
    {
      key: 'yes',
      value: yes,
      className: muted ? 'bg-border-subtle' : 'bg-status-success',
    },
    {
      key: 'no',
      value: explicit,
      className: muted ? 'border-border-subtle border' : 'bg-status-danger',
    },
    {
      key: 'no-counted',
      value: no - explicit,
      className: 'bg-status-danger/40',
    },
  ].filter((segment) => segment.value > 0);
  // The 2px gaps belong inside the track; clamp only geometry, never the figures.
  const gaps = (segments.length - 1) * 2;
  // Let larger segments shrink when a tiny final share needs its 4px minimum.
  return (
    <div
      data-tally-bar=""
      aria-hidden="true"
      className="gap-space-1 relative flex h-2 w-full min-w-0"
    >
      {segments.map((segment, index) => {
        const last = index === segments.length - 1;
        return (
          <span
            key={segment.key}
            data-tally-segment={segment.key}
            className={`${segment.className} rounded-pill h-full min-w-[4px] ${last ? 'flex-1' : ''}`}
            style={
              last
                ? undefined
                : {
                    width: `calc((100% - ${gaps}px) * ${segment.value / 100})`,
                  }
            }
          />
        );
      })}
      {line !== null && (!infoAction || constitutionalBasis(row) !== null) ? (
        <span
          data-tally-threshold=""
          className="border-text-primary absolute -top-1 bottom-[-4px] w-0 border-s-2"
          style={{
            insetInlineStart: `clamp(0px, calc(${line}% - 1px), calc(100% - 2px))`,
          }}
        />
      ) : null}
    </div>
  );
}

/** Info Actions with a pass rule (NCL, budget, or one the action states). */
function constitutionalBasis(
  row: BodyTally | undefined,
): 'net_change_limit' | 'budget' | 'proposal' | null {
  for (const basis of ['net_change_limit', 'budget', 'proposal'] as const)
    if (row?.availability?.includes(basis)) return basis;
  return null;
}
