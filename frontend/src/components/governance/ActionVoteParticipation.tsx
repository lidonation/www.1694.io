import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  Slider,
  SliderControl,
  SliderTrack,
  SliderThumb,
  SliderIndicator,
} from '@ui-sdk/react/slider';
import { Money } from '@/components/formatting/Money';
import { Button } from '@/components/ui/Button';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import type { ActionTurnout } from '@/services/requests/actionTurnout.contract';
import type { BodyTally } from '../../../types/governance-tally';
import { displayThreshold } from '@/lib/governanceThreshold';

const bodies = ['drep', 'spo', 'committee'] as const;
type Body = (typeof bodies)[number];
type Ballot = GovernanceActionDetailRecord['votes']['cast'][number];
type Point = ActionTurnout['points'][number];
const bodyAt = (point: Point, body: Body) =>
  point[body === 'committee' ? 'constitutional_committee' : body];

function observed(point: Point, body: Body) {
  const row = bodyAt(point, body);
  return row.status === 'observed' &&
    row.eligible_voters &&
    row.voted_voters !== null
    ? {
        voted: row.voted_voters,
        total: row.eligible_voters,
        share: row.voted_voters / row.eligible_voters,
      }
    : null;
}

function snapshot(body: Body, row?: Ballot) {
  if (!row || row.didNotVote == null) return null;
  const voted = row.yes + row.no + row.abstain;
  // Non-voters and cast voters use different populations outside the committee.
  if (body !== 'committee' && voted !== 0) return null;
  const total = voted + row.didNotVote;
  return total > 0 ? { voted, total, share: voted / total } : null;
}

function TurnoutPlot({
  values,
  selected,
  epoch,
}: {
  values: (number | null)[];
  selected: number;
  epoch: number | null;
}) {
  const t = useTranslations('governanceActionDetail.participation');
  const { number } = useFormatter();
  const x = (i: number) =>
    values.length === 1 ? 177 : 54 + (246 * i) / (values.length - 1);
  const y = (value: number) => 112 - 96 * value;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 310 141"
      className="w-full"
      data-turnout-plot=""
    >
      {[1, 0.5, 0].map((share) => (
        <g key={share}>
          <path className="stroke-border-subtle" d={`M54 ${y(share)}H300`} />
          <text
            className="fill-text-secondary"
            x="46"
            y={y(share) + 4}
            textAnchor="end"
            fontSize="11"
          >
            {number(share, { style: 'percent' })}
          </text>
        </g>
      ))}
      {values.length > 1 && (
        <path
          className="stroke-border-control"
          strokeDasharray="3 4"
          d={`M${x(selected)} 16V112`}
        />
      )}
      {values.map((value, i) => {
        if (value === null) return null;
        const previous = values[i - 1];
        return (
          <g key={i}>
            {previous != null && (
              <path
                className="stroke-action-primary"
                strokeWidth="2.5"
                fill="none"
                d={`M${x(i - 1)} ${y(previous)}L${x(i)} ${y(value)}`}
              />
            )}
            <circle
              className="fill-action-primary stroke-surface-raised"
              strokeWidth="1.5"
              cx={x(i)}
              cy={y(value)}
              r={i === selected ? 5 : 3.5}
            />
          </g>
        );
      })}
      <text
        className="fill-text-secondary"
        x="177"
        y="135"
        textAnchor="middle"
        fontSize="11"
      >
        {epoch === null ? t('snapshotLabel') : t('epoch', { epoch })}
      </text>
    </svg>
  );
}

function Ballots({
  row,
  open,
  yesShare,
}: {
  row: Ballot;
  open: boolean;
  /** Yes share of non-abstaining stake required (0-1), marked on the chart. */
  yesShare?: number;
}) {
  const t = useTranslations('governanceActionDetail');
  const choice = useTranslations('votesTab');
  const vote = useTranslations('governanceReference.vote');
  const { number } = useFormatter();
  const items = [
    [choice('yes'), row.yes, row.yesStakeLovelace, 'bg-status-success'],
    [t('explicitNo'), row.no, row.noStakeLovelace, 'bg-status-danger'],
    [
      choice('abstain'),
      row.abstain,
      row.abstainStakeLovelace,
      'bg-text-secondary',
    ],
    [
      vote(open ? 'notVotedYet' : 'notVoted'),
      row.didNotVote,
      row.didNotVoteStakeLovelace,
      'bg-border-control',
    ],
  ] as const;
  const available = items.map(([, count, stake]) =>
    row.body === 'committee'
      ? count === null
        ? null
        : BigInt(count)
      : stake == null
        ? null
        : BigInt(stake),
  );
  const total = available.every((amount) => amount !== null)
    ? available.reduce<bigint>(
        (sum, value) => sum + (value ?? BigInt(0)),
        BigInt(0),
      )
    : BigInt(0);
  // Draw what is known: a missing non-voter count still leaves the cast split.
  const known = available.reduce<bigint>(
    (sum, value) => sum + (value ?? BigInt(0)),
    BigInt(0),
  );
  // Abstain sits outside active voting stake, so the line moves with it.
  const abstain = available[2];
  // With non-voters unknown (the committee), the bar spans cast votes only.
  const span = total > BigInt(0) ? total : known;
  const marker =
    yesShare !== undefined && span > BigInt(0) && abstain !== null
      ? (yesShare * Number(span - abstain) * 100) / Number(span)
      : null;
  return (
    <>
      {known > BigInt(0) && (
        <div className="relative">
          <div
            aria-hidden="true"
            data-ballot-chart=""
            className="bg-surface-sunken rounded-pill flex h-3 overflow-hidden"
          >
            {items.map(([label, , , tone], index) => {
              const weight = available[index];
              if (!weight) return null;
              return (
                <span
                  key={label}
                  data-ballot-segment={index}
                  className={tone}
                  style={{
                    width: `${Number((weight * BigInt(1_000_000)) / known) / 10_000}%`,
                  }}
                />
              );
            })}
          </div>
          {marker !== null && (
            <span
              aria-hidden="true"
              data-ballot-threshold=""
              className="border-text-primary absolute -top-1 -bottom-1 border-s-2"
              style={{
                insetInlineStart: `clamp(0px, calc(${marker}% - 1px), calc(100% - 2px))`,
              }}
            />
          )}
        </div>
      )}
      <dl
        className="type-caption gap-x-space-2 gap-y-space-1 grid grid-cols-[auto_minmax(0,1fr)] items-baseline"
        data-vote-ballots=""
      >
        {items.map(([label, count, stake, tone], index) => {
          const amount = lovelaceAdaValue(stake);
          const weight = available[index];
          return (
            <div key={label} className="contents">
              <dt className="text-text-secondary gap-space-2 flex items-center">
                <span
                  aria-hidden="true"
                  className={`rounded-pill size-2 shrink-0 ${tone}`}
                />
                {label}
              </dt>
              <dd className="m-0 text-end wrap-anywhere">
                {row.body === 'committee' ? (
                  count === null ? (
                    '—'
                  ) : (
                    number(count)
                  )
                ) : amount === null ? (
                  count === null ? (
                    '—'
                  ) : (
                    number(count)
                  )
                ) : (
                  <Money value={amount} />
                )}
                {total > BigInt(0) && weight !== null && (
                  <>
                    {' '}
                    ·{' '}
                    <b>
                      {number(
                        Number((weight * BigInt(1_000_000)) / total) /
                          1_000_000,
                        {
                          style: 'percent',
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        },
                      )}
                    </b>
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {row.body === 'committee' && row.didNotVoteMembers?.length ? (
        <p
          data-ballot-non-voters=""
          className="type-caption text-text-secondary wrap-anywhere"
        >
          {vote(open ? 'notVotedYet' : 'notVoted')}:{' '}
          {row.didNotVoteMembers.join(', ')}
        </p>
      ) : null}
    </>
  );
}

function YesSupport({ tally }: { tally?: BodyTally }) {
  const t = useTranslations('governanceActionDetail.participation');
  const { number } = useFormatter();
  const percent = (n: number) =>
    number(n / 100, {
      style: 'percent',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const yes = tally?.yesPercentage ?? null;
  const no = tally?.noPercentage ?? null;
  const actualThreshold = tally?.threshold ?? null;
  const threshold = displayThreshold(tally) ?? actualThreshold;
  const observed = yes !== null && no !== null && yes + no > 0;
  const explicit = Math.min(no ?? 0, tally?.explicitNoPercentage ?? no ?? 0);
  return (
    <div className="gap-space-2 flex flex-col">
      <p className="type-caption-strong">
        {observed
          ? t('yesShare', { value: percent(yes) })
          : t('supportUnavailable')}
      </p>
      {observed && (
        <div
          aria-hidden="true"
          className="bg-surface-sunken rounded-pill relative flex h-3"
          data-vote-support=""
        >
          <span
            className="bg-status-success rounded-s-pill"
            style={{ width: `${yes}%` }}
          />
          <span
            className="bg-status-danger"
            style={{ width: `${explicit}%` }}
          />
          <span
            className="bg-status-danger/30 rounded-e-pill"
            style={{ width: `${no - explicit}%` }}
          />
          {threshold !== null && (
            <span
              data-vote-threshold=""
              className="border-text-primary absolute -top-1 -bottom-1 border-s-2"
              style={{
                insetInlineStart: `clamp(0px, calc(${threshold}% - 1px), calc(100% - 2px))`,
              }}
            />
          )}
        </div>
      )}
      <p className="type-caption text-text-secondary">
        {threshold === null
          ? t('thresholdUnavailable')
          : t(actualThreshold === null ? 'requiredFallback' : 'required', {
              value: percent(threshold),
            })}
        {observed && actualThreshold !== null && (
          <> · {t(yes >= actualThreshold ? 'met' : 'short')}</>
        )}
      </p>
    </div>
  );
}

export function ActionVoteParticipation({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useTranslations('governanceActionDetail');
  const voterText = useTranslations('governanceActionVoters');
  const { number } = useFormatter();
  const { votes } = record;
  const points = record.turnout?.points ?? [];
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const last = points.length - 1;
  const selected = Math.min(picked ?? last, last);
  const point = points[selected];
  useEffect(() => {
    if (!playing || selected >= last) return;
    const timer = window.setTimeout(() => {
      setPicked(selected + 1);
      if (selected + 1 === last) setPlaying(false);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [playing, selected, last]);

  const info = record.type === 'info';
  const ncl = info && record.isNetChangeLimit === true;
  // The required Yes share each body's ballot chart marks, if any applies.
  const ballotThreshold = (body: string) => {
    // TREASURY-01a: DReps alone decide an NCL, > 50%.
    if (ncl) return body === 'drep' ? 0.5 : undefined;
    if (info) return undefined;
    const tally = record.votes.tallies.find((row) => row.body === body);
    const value = displayThreshold(tally);
    return value === null ? undefined : value / 100;
  };
  const snapshotEpoch = votes.evaluationEpoch;
  const eligible = (body: Body) =>
    votes.votingBodies.includes(body) &&
    !(body === 'drep' && votes.bootstrapPhase === true);
  const uncertainPool =
    record.type === 'parameter-change' &&
    votes.securityRelevant == null &&
    !eligible('spo');
  const applicable = votes.tallies.filter(({ body }) => eligible(body));
  const known = applicable.filter(
    (row) =>
      row.threshold !== null &&
      row.yesPercentage !== null &&
      row.noPercentage !== null &&
      row.yesPercentage + row.noPercentage > 0,
  );
  const allKnown =
    !uncertainPool &&
    known.length > 0 &&
    known.length === bodies.filter(eligible).length;
  return (
    <div
      className="gap-space-4 flex min-w-0 flex-col"
      data-vote-participation=""
    >
      <div className="bg-surface-sunken rounded-medium p-space-4 gap-space-1 flex flex-col">
        <p className="type-body-strong">
          {ncl
            ? t('participation.nclThreshold', {
                // Cardano Constitution, Appendix I, TREASURY-01a: strictly > 50%.
                value: number(0.5, { style: 'percent' }),
              })
            : info
              ? t('participation.nonBinding')
              : allKnown
                ? t('participation.thresholdsMet', {
                    met: known.filter(
                      (row) => row.yesPercentage! >= row.threshold!,
                    ).length,
                    total: known.length,
                  })
                : t('participation.approval')}
        </p>
        <p className="type-caption text-text-secondary">
          {ncl
            ? t('participation.nonBinding')
            : info
              ? t('participation.signal')
              : snapshotEpoch == null
                ? t('participation.snapshotLabel')
                : t('participation.approvalEpoch', { epoch: snapshotEpoch })}
        </p>
      </div>
      <div className="gap-space-2 flex flex-wrap items-baseline justify-between">
        <h3 className="type-title-sm">{t('participation.turnout')}</h3>
        <p className="type-caption text-text-secondary">
          {point
            ? t(`participation.cutoff.${point.cutoff.kind}`, {
                epoch: point.epoch,
              })
            : t('participation.snapshotLabel')}
        </p>
      </div>
      {last > 0 && (
        <div className="gap-space-3 flex items-center">
          <Button
            variant="secondary"
            onClick={() => {
              if (!playing && selected === last) setPicked(0);
              setPlaying(!playing);
            }}
          >
            {t(playing ? 'participation.pause' : 'participation.play')}
          </Button>
          <Slider
            className="min-w-0 flex-1"
            min={points[0].epoch}
            max={points[last].epoch}
            value={point.epoch}
            onValueChange={(epoch) => {
              setPlaying(false);
              setPicked(epoch - points[0].epoch);
            }}
          >
            <SliderControl className="px-space-2 flex h-8 items-center">
              <SliderTrack className="bg-border-control rounded-pill relative h-1.5 w-full">
                <SliderIndicator className="bg-action-primary rounded-pill absolute h-full" />
                <SliderThumb
                  aria-label={t('participation.chooseEpoch')}
                  className="bg-action-primary rounded-pill size-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
                />
              </SliderTrack>
            </SliderControl>
          </Slider>
        </div>
      )}
      {!point && !votes.votingBodies.length && (
        <p className="type-caption text-text-secondary">
          {voterText('unavailable')}
        </p>
      )}
      {(point || votes.votingBodies.length > 0) && (
        <div className="divide-border-subtle border-border-subtle grid min-w-0 divide-y border-y lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {bodies.map((body) => {
            const ballot = votes.cast.find((row) => row.body === body);
            const entry = point && bodyAt(point, body);
            const canVote = entry
              ? entry.eligibility === 'eligible'
              : eligible(body);
            const turnout = point
              ? observed(point, body)
              : snapshot(body, ballot);
            const values = point
              ? points.map((epoch) => observed(epoch, body)?.share ?? null)
              : [turnout?.share ?? null];
            return (
              <section
                key={body}
                data-voting-body={body}
                className="gap-space-2 p-space-4 flex min-w-0 flex-col"
              >
                <h4 className="type-body-strong">{t(`body.${body}`)}</h4>
                {!canVote ? (
                  <p
                    className="type-caption text-text-secondary"
                    data-voting-ineligible={
                      entry?.eligibility === 'unknown' ||
                      (!entry && body === 'spo' && uncertainPool)
                        ? undefined
                        : ''
                    }
                  >
                    {t(
                      entry?.eligibility === 'unknown' ||
                        (!entry && body === 'spo' && uncertainPool)
                        ? 'participation.eligibilityUnknown'
                        : !entry &&
                            body === 'drep' &&
                            votes.bootstrapPhase === true &&
                            votes.votingBodies.includes(body)
                          ? 'participation.bootstrap'
                          : 'participation.ineligible',
                    )}
                  </p>
                ) : (
                  <>
                    {turnout ? (
                      <div className="gap-space-2 flex flex-wrap items-baseline">
                        <p className="type-title-md" data-turnout-value="">
                          {number(turnout.share, {
                            style: 'percent',
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </p>
                        <p className="type-caption text-text-secondary">
                          {t('participation.voted', {
                            voted: turnout.voted,
                            total: turnout.total,
                            body,
                          })}
                        </p>
                      </div>
                    ) : (
                      <p className="type-caption text-text-secondary">
                        {t(
                          entry?.status === 'no_eligible_voters'
                            ? 'participation.noEligible'
                            : 'participation.turnoutUnavailable',
                        )}
                      </p>
                    )}
                    {values.some((value) => value !== null) && (
                      <TurnoutPlot
                        values={values}
                        selected={Math.max(selected, 0)}
                        epoch={point?.epoch ?? snapshotEpoch ?? null}
                      />
                    )}
                    {eligible(body) && (!info || ballot) && (
                      <div className="border-border-subtle gap-space-3 pt-space-3 flex flex-col border-t">
                        {!info && (
                          <YesSupport
                            tally={votes.tallies.find(
                              (row) => row.body === body,
                            )}
                          />
                        )}
                        {ballot && (
                          <Ballots
                            row={ballot}
                            open={record.status === 'voting'}
                            yesShare={ballotThreshold(body)}
                          />
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
