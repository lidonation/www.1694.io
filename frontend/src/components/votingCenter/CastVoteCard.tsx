'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { CastIcon } from './CastIcon';
import { Button } from '@ui-sdk/react/button';
import { Link } from '@/navigation';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import type { QueueAction } from '@/services/requests/votingCenter';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import { ProposalContext } from './ProposalContext';
import { BallotChoiceControls } from './BallotChoiceControls';
import { RationaleDialog } from './RationaleDialog';
import type { CastRows } from './CastRow';
import type { ListedAction } from './WhoIsAsking';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import './castVote.css';

/** The DRep card's rationale button: the ballot draft once voted, else the local draft. */
function drepRationaleLabel(row: { hasEntry: boolean; hasRationale: boolean }) {
  if (row.hasEntry) return 'ballot.rationaleLabel';
  return row.hasRationale ? 'rationale.draftLabel' : 'castCard.add';
}

export function CastVoteCard({
  row,
  role = 'drep',
  locked,
  showSignals = true,
  credential,
  typeLabel,
  epoch,
  entries,
  listed,
  rows,
  onRow,
}: {
  row: QueueAction & { hasEntry: boolean; hasRationale: boolean };
  role?: import('@/services/requests/votingCenterBallot').BallotRole;
  locked?: boolean;
  showSignals?: boolean;
  credential: string;
  typeLabel: string | null;
  epoch?: number;
  entries: readonly BallotEntry[];
  listed: readonly ListedAction[];
  rows: CastRows;
  onRow: (row: keyof CastRows, open: boolean) => void;
}) {
  const t = useTranslations('votingCenter');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60000 });
  const close = row.closesAt ? Date.parse(row.closesAt) : NaN;
  const days = Math.ceil((close - now.getTime()) / 86400000);
  const href = `/voting-center/actions/${canonicalGovernanceActionId(row.action) ?? ''}`;
  const { signals } = row;
  const bar = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  // The stylesheet decides where the bar is pinned, by the width of the card.
  useLayoutEffect(
    () => setPinned(getComputedStyle(bar.current!).position === 'sticky'),
    [],
  );
  return (
    <article className="cast-card min-w-0 wrap-anywhere">
      <div className="cast-body">
        <div className="cast-pair">
          {typeLabel && <span className="cast-tag">{typeLabel}</span>}
          <span className="cast-time">
            <CastIcon name="clock" />
            {Number.isFinite(close) ? (
              <span>
                {t('closesIn', {
                  when: format.dateTime(new Date(close), {
                    dateStyle: 'medium',
                  }),
                })}
                {days > 0 && ` · ${t('castCard.left', { days })}`}
              </span>
            ) : (
              t('epoch', { epoch: row.expiryEpoch })
            )}
          </span>
        </div>
        <h2>
          <Link href={href}>{row.title ?? t('review.untitled')}</Link>
        </h2>
        {row.status.kind === 'changed' && (
          <p className="type-caption text-text-secondary">
            {t('status.changedLine', {
              vote: t(`choice.${row.status.vote}`),
              lean: t(`choice.${row.status.lean}`),
            })}
          </p>
        )}
        <ProposalContext
          action={row.action}
          epoch={epoch}
          entries={entries}
          listed={listed}
          pinned={pinned}
          rows={rows}
          onRow={onRow}
        />
        {showSignals && (
          <div className="cast-signals">
            {signals.count ? (
              <>
                <span>{t('castCard.signals', { count: signals.count })}</span>
                <span className="cast-chart" aria-hidden>
                  {(['yes', 'no', 'abstain'] as const).map(
                    (choice) =>
                      signals[choice] > 0 && (
                        <i
                          key={choice}
                          data-choice={choice}
                          style={{ flex: signals[choice] }}
                        />
                      ),
                  )}
                </span>
                <span>
                  {t('castCard.breakdown', {
                    yes: signals.yes,
                    no: signals.no,
                    abstain: signals.abstain,
                  })}
                </span>
              </>
            ) : (
              t('noSignals')
            )}
          </div>
        )}
      </div>
      <footer ref={bar} className="cast-pair">
        <BallotChoiceControls
          segmented
          role={role}
          locked={locked}
          credential={credential}
          action={row.action}
          previousChoice={row.vote?.choice}
        />
        {role === 'committee' &&
          row.hasEntry &&
          entries.some(
            (entry) => entry.action === row.action && entry.inBallot,
          ) && (
            <RationaleDialog
              scope={{
                credential,
                actionRef: row.action,
                network: CONFIGURED_NETWORK_ID,
                role: 'committee',
              }}
              // Delegator signals are a DRep panel; committee cards never show them.
              action={{ ...row, signals: undefined }}
              trigger={
                <Button className="cast-note">
                  <CastIcon name="pen" />
                  {t('ballot.rationaleLabel')}
                </Button>
              }
            />
          )}
        {role === 'drep' && (
          <RationaleDialog
            scope={{
              credential,
              actionRef: row.action,
              network: CONFIGURED_NETWORK_ID,
            }}
            action={row}
            trigger={
              <Button className="cast-note">
                <CastIcon name="pen" />
                {t(drepRationaleLabel(row))}
              </Button>
            }
          />
        )}
      </footer>
    </article>
  );
}
