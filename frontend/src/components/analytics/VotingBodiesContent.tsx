'use client';
import { useFormatter, useLocale, useNow, useTranslations } from 'next-intl';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import english from '../../../messages/analytics-bodies.en.json';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartDataTable } from '@/components/charts/ChartDataTable';
import { SeriesMark, seriesColors } from '@/components/charts/SeriesMark';
import type { ChartCardProps, ChartRow } from '@/components/charts/chart.types';
import { ActionId } from '@/components/governance/ActionId';
import { analyticsCalendar, epochBoundary } from '@/lib/analyticsEpochs';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import type { AnalyticsContent } from './analytics.types';
import {
  votingActionTypes,
  type VotingBody,
  type BodyTypeAverage,
  type VotingBodiesAnalyticsResponse as Response,
} from './votingBodiesAnalytics.types';

const bodies = ['drep', 'spo', 'committee'] as const;
const ids = ['votes', 'turnout', 'seats', 'terms'] as const;
const definitions = [
  'epoch',
  'body',
  'closed',
  'shares',
  'turnout',
  'minimum',
  'term',
] as const;
const calendar = analyticsCalendar[CONFIGURED_NETWORK];
const average = (values: (number | null)[]) =>
  values.length && values.every((v) => v !== null)
    ? values.reduce<number>((n, v) => n + (v ?? 0), 0) / values.length
    : null;

export function useVotingBodiesContent(
  response: Response | undefined,
  onRetry: () => void,
): AnalyticsContent {
  const t = useFeatureTranslations('analyticsBodies', english);
  const reference = useTranslations('governanceReference');
  const format = useFormatter();
  const locale = useLocale();
  const now = useNow({ updateInterval: 60_000 }).getTime();
  const count = (value: number | null | undefined) =>
    value == null ? '—' : format.number(value);
  const percent = (value: number | null | undefined) =>
    value == null
      ? '—'
      : format.number(value / 100, {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });
  const title = (type: (typeof votingActionTypes)[number]) =>
    reference(`type.${type}`);
  const poolDown =
    response?.coverage.poolSnapshotsFromEpoch === null ||
    response?.turnout.points.some(
      (p) =>
        p.body === 'spo' &&
        p.reasons.some((r) => r.includes('pool') && r.includes('unavailable')),
    );
  const periodPoints =
    response?.turnout.status === 'unavailable'
      ? []
      : (response?.turnout.points.filter(
          (p) =>
            p.closedEpoch >= response.period.from &&
            p.closedEpoch <=
              Math.min(response.period.to, response.turnout.latestEpoch ?? -1),
        ) ?? []);
  const bodyAverage = (body: VotingBody) =>
    average(periodPoints.filter((p) => p.body === body).map((p) => p.turnout));
  const shares = (p: BodyTypeAverage | undefined) =>
    t('shares', {
      yes: percent(p?.yes),
      no: percent(p?.no),
      abstain: percent(p?.abstain),
    });
  const turnout = (p: BodyTypeAverage) =>
    p.body === 'spo' && p.type === 'parameter_change'
      ? t('poolCount', {
          value: percent(p.turnout),
          voted: count(p.votedActions),
          closed: count(p.closedActions),
        })
      : t('turnoutValue', { value: percent(p.turnout) });
  return {
    figures: [
      { label: t('closed'), value: count(response?.closedActions) },
      ...bodies.map((body) => ({
        label: t('bodyTurnout', { body: t(body) }),
        value: percent(body === 'spo' && poolDown ? null : bodyAverage(body)),
        detail: t('averageOver', {
          count: count(periodPoints.filter((p) => p.body === body).length),
        }),
      })),
    ],
    definitions: definitions.map((key) => ({
      term: t(`definitions.${key}`),
      description: t(`definitions.${key}Body`),
    })),
    charts: ids.map((id, index) => {
      const s =
        id === 'votes'
          ? response?.votesByType
          : id === 'turnout'
            ? response?.turnout
            : response?.committee;
      return {
        id: `bodies-${id}`,
        title: t(id),
        unit: t(`${id === 'votes' ? 'shares' : id}Unit`),
        source: s?.source ?? '',
        firstEpoch: s?.onRecordFromEpoch ?? calendar.governanceFrom,
        fullWidth: index < 2,
        render: ({ view, period }) => {
          const end = Math.min(period.to, s?.latestEpoch ?? period.to);
          const stale = isMetricsStale(
            {
              updatedAt: s?.updatedAt,
              epoch: s?.latestEpoch,
              chainEpoch: response?.chainEpoch,
            },
            now,
          );
          const committee =
            response?.committee.status === 'unavailable'
              ? []
              : (response?.committee.points
                  .filter((p) => p.epoch >= period.from && p.epoch <= end)
                  .sort((a, b) => a.epoch - b.epoch) ?? []);
          const current = committee.at(-1);
          const points = periodPoints.filter(
            (p) => p.closedEpoch >= period.from && p.closedEpoch <= end,
          );
          const row = (
            epoch: number,
            values: ChartRow['values'],
            key = String(epoch),
            label?: string,
          ): ChartRow => ({
            id: key,
            epoch,
            ended: epochBoundary(epoch + 1, calendar).toISOString(),
            values,
            label,
          });
          const common: Omit<
            ChartCardProps,
            'kind' | 'unit' | 'series' | 'rows' | 'sentence'
          > = {
            title: t(id),
            definition: t(
              `definitions.${id === 'votes' ? 'shares' : id === 'seats' ? 'minimum' : id === 'terms' ? 'term' : 'turnout'}Body`,
            ),
            definitionsHref: '#analytics-definitions',
            unitDescription: t(`${id === 'votes' ? 'shares' : id}Unit`),
            source: s?.source ?? '',
            onRecordFrom: s?.onRecordFromEpoch ?? calendar.governanceFrom,
            recordStartKnown: s?.onRecordFromEpoch != null,
            updatedEpoch: s?.latestEpoch ?? null,
            dataThroughEpoch: end,
            period,
            view,
            onRetry,
            status: !response
              ? 'loading'
              : s?.status === 'unavailable' || (index < 2 && poolDown)
                ? 'error'
                : 'ready',
          };
          if (id === 'votes') {
            const averages = response?.votesByType.points ?? [];
            const closed = (type: (typeof votingActionTypes)[number]) =>
              Math.max(
                0,
                ...averages
                  .filter((p) => p.type === type)
                  .map((p) => p.closedActions),
              );
            const absent = (
              body: VotingBody,
              type: (typeof votingActionTypes)[number],
            ) =>
              body === 'spo' && type === 'parameter_change'
                ? t('securityNone')
                : t('notEligible', {
                    body:
                      body === 'committee'
                        ? 'The Constitutional Committee'
                        : t(`${body}Heading`),
                    verb: body === 'committee' ? 'does' : 'do',
                  });
            const cell = (
              body: VotingBody,
              type: (typeof votingActionTypes)[number],
            ) => {
              const p = averages.find(
                (p) => p.type === type && p.body === body,
              );
              if (!p || !p.eligibleActions)
                return (
                  <p className="type-body-small text-text-secondary">
                    {absent(body, type)}
                  </p>
                );
              return (
                <div className="space-y-2">
                  <p className="type-body-small">{shares(p)}</p>
                  {p.yes !== null && p.no !== null && p.abstain !== null ? (
                    <div
                      data-share-bar
                      aria-hidden="true"
                      className="flex h-2 overflow-hidden rounded-full"
                    >
                      {[p.yes, p.no, p.abstain].map((value, i) => (
                        <span
                          key={['yes', 'no', 'abstain'][i]}
                          style={{
                            width: `${value}%`,
                            background: seriesColors[[0, 1, 3][i]],
                          }}
                        />
                      ))}
                    </div>
                  ) : null}
                  <p className="type-caption text-text-secondary">
                    {turnout(p)}
                  </p>
                </div>
              );
            };
            const tableRows = votingActionTypes.flatMap((type) =>
              closed(type)
                ? bodies.map((body) => ({
                    type,
                    body,
                    p: averages.find((p) => p.type === type && p.body === body),
                  }))
                : [{ type, body: null, p: undefined }],
            );
            const table = (
              <ChartDataTable
                caption={t('votes')}
                rows={tableRows}
                rowKey={(p) => `${p.type}:${p.body}`}
                minWidth={900}
                columns={[
                  {
                    key: 'type',
                    header: t('type'),
                    cell: (p) => title(p.type),
                  },
                  {
                    key: 'body',
                    header: t('body'),
                    cell: (p) =>
                      p.body ? t(`${p.body}Heading`) : t('noClosed'),
                  },
                  {
                    key: 'votes',
                    header: t('definitions.shares'),
                    cell: (p) =>
                      !p.body
                        ? t('noClosed')
                        : p.p?.eligibleActions
                          ? shares(p.p)
                          : absent(p.body, p.type),
                  },
                  {
                    key: 'turnout',
                    header: t('share'),
                    cell: (p) => (p.p?.eligibleActions ? turnout(p.p) : '—'),
                  },
                ]}
              />
            );
            const grid = (
              <div data-voting-grid className="space-y-5">
                <div className="hidden grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,1fr))] gap-4 min-[64rem]:grid">
                  <span />
                  {bodies.map((b) => (
                    <div key={b} className="type-label">
                      {t(`${b}Heading`)}
                      <p className="type-caption text-text-secondary">
                        {t(b === 'committee' ? 'membersUnit' : 'power')}
                      </p>
                    </div>
                  ))}
                </div>
                {votingActionTypes.map((type) => (
                  <div
                    key={type}
                    data-voting-type={type}
                    className="border-border-subtle grid gap-4 border-t pt-4 min-[64rem]:grid-cols-4"
                  >
                    <div>
                      <h4 className="type-label">{title(type)}</h4>
                      <p className="type-caption text-text-secondary mt-2">
                        {t('typeClosed', { count: count(closed(type)) })}
                      </p>
                    </div>
                    {!closed(type) ? (
                      <p className="type-body-small text-text-secondary min-[64rem]:col-span-3">
                        {t('noClosed')}
                      </p>
                    ) : (
                      <div className="grid gap-4 md:grid-cols-3 min-[64rem]:col-span-3">
                        {bodies.map((body) => (
                          <div key={body} className="min-w-0">
                            <h5 className="type-label min-[64rem]:sr-only">
                              {t(`${body}Heading`)}
                            </h5>
                            <p className="type-caption text-text-secondary mb-2 min-[64rem]:sr-only">
                              {t(
                                body === 'committee' ? 'membersUnit' : 'power',
                              )}
                            </p>
                            {cell(body, type)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
            return (
              <ChartCard
                {...common}
                kind="bars"
                unit="count"
                series={[{ key: 'closed', label: t('closed'), derived: true }]}
                rows={[
                  row(period.from, { closed: response?.closedActions ?? null }),
                ]}
                chartContent={grid}
                tableContent={table}
                sentence={() =>
                  t('votesSentence', { count: count(response?.closedActions) })
                }
                stale={stale}
                beforeChart={
                  <div className="type-caption text-text-secondary mb-3 flex flex-wrap gap-4">
                    {(['yes', 'no', 'abstain'] as const).map((v, i) => (
                      <span key={v} className="flex items-center gap-1">
                        <svg
                          width="16"
                          height="16"
                          aria-hidden="true"
                          style={{ color: seriesColors[[0, 1, 3][i]] }}
                        >
                          <SeriesMark index={[0, 1, 3][i]} />
                        </svg>
                        {t(v)}
                      </span>
                    ))}
                  </div>
                }
              />
            );
          }
          if (id === 'turnout') {
            return (
              <ChartCard
                {...common}
                kind="marks"
                unit="percent"
                series={[{ key: 'turnout', label: t('share'), derived: true }]}
                rows={points.map((p) =>
                  row(
                    p.closedEpoch,
                    { turnout: p.turnout },
                    `${p.actionId}:${p.body}`,
                    p.actionId,
                  ),
                )}
                sentence={() =>
                  t('turnoutSentence', {
                    drep: percent(
                      average(
                        points
                          .filter((p) => p.body === 'drep')
                          .map((p) => p.turnout),
                      ),
                    ),
                    spo: percent(
                      average(
                        points
                          .filter((p) => p.body === 'spo')
                          .map((p) => p.turnout),
                      ),
                    ),
                    committee: percent(
                      average(
                        points
                          .filter((p) => p.body === 'committee')
                          .map((p) => p.turnout),
                      ),
                    ),
                  })
                }
                beforeChart={
                  stale ? (
                    <p className="type-caption text-status-warning mb-3">
                      {t('lastUpdate', { epoch: end })}
                    </p>
                  ) : undefined
                }
                chartContent={
                  <div className="grid gap-3">
                    {bodies.map((body) => {
                      const selected = points.filter((p) => p.body === body);
                      const mean = average(selected.map((p) => p.turnout));
                      return (
                        <ChartCard
                          {...common}
                          key={body}
                          embedded
                          plotHeight={160}
                          title={t(`${body}Heading`)}
                          kind="marks"
                          unit="percent"
                          domain={[0, 100]}
                          referenceValue={mean ?? undefined}
                          rollingAverage={mean === null ? [] : undefined}
                          referenceLabel={t('average', {
                            value: percent(mean),
                          })}
                          series={[
                            {
                              key: 'turnout',
                              label: t('share'),
                              derived: true,
                            },
                          ]}
                          rows={selected.map((p) =>
                            row(
                              p.closedEpoch,
                              { turnout: p.turnout },
                              p.actionId,
                              p.actionId,
                            ),
                          )}
                          sentence={() =>
                            t('average', { value: percent(mean) })
                          }
                        />
                      );
                    })}
                  </div>
                }
                tableContent={
                  <div className="space-y-5">
                    {bodies.map((body) => (
                      <div key={body}>
                        <h4 className="type-label mb-3">
                          {t(`${body}Heading`)}
                        </h4>
                        <ChartDataTable
                          caption={t(`${body}Heading`)}
                          rows={points.filter((p) => p.body === body)}
                          rowKey={(p) => p.actionId}
                          minWidth={700}
                          columns={[
                            {
                              key: 'action',
                              header: t('action'),
                              cell: (p) => p.actionId,
                            },
                            {
                              key: 'type',
                              header: t('type'),
                              cell: (p) => title(p.type),
                            },
                            {
                              key: 'epoch',
                              header: t('epoch'),
                              cell: (p) => count(p.closedEpoch),
                            },
                            {
                              key: 'turnout',
                              header: t('share'),
                              cell: (p) => percent(p.turnout),
                            },
                          ]}
                        />
                      </div>
                    ))}
                  </div>
                }
              >
                {s?.status === 'partial' ? (
                  <p className="type-caption text-text-secondary mt-3">
                    {t('missing')}
                  </p>
                ) : null}
                {points.some((p) => p.denominator === 'current') ? (
                  <p className="type-caption text-text-secondary mt-3">
                    {t('currentDenominator')}
                  </p>
                ) : null}
              </ChartCard>
            );
          }
          const seatRows = committee.map((p) =>
            row(p.epoch, { seated: p.seated, minimum: p.minimumSize }),
          );
          if (id === 'seats')
            return (
              <ChartCard
                {...common}
                kind="line"
                unit="count"
                stepped
                startAtZero
                series={[
                  { key: 'seated', label: t('seatedLabel') },
                  { key: 'minimum', label: t('minimumLabel') },
                ]}
                rows={seatRows}
                sentence={() =>
                  t('seatsSentence', {
                    seated: count(current?.seated),
                    minimum: count(current?.minimumSize),
                    epoch: count(current?.epoch),
                  })
                }
                stale={stale}
                beforeChart={
                  current ? (
                    <div className="my-3 space-y-3">
                      <p className="type-title-sm">
                        {t('seated', { count: count(current.seated) })} ·{' '}
                        {t('minimum', { count: count(current.minimumSize) })}
                      </p>
                      {current.seated !== null &&
                      current.minimumSize !== null ? (
                        <svg
                          viewBox="0 0 300 24"
                          className="h-6 w-full"
                          aria-hidden="true"
                        >
                          <rect
                            x="0"
                            y="8"
                            height="8"
                            width={
                              (300 * current.seated) /
                              Math.max(current.seated, current.minimumSize, 1)
                            }
                            fill="var(--data-1)"
                          />
                          <line
                            x1={
                              (300 * current.minimumSize) /
                                Math.max(
                                  current.seated,
                                  current.minimumSize,
                                  1,
                                ) -
                              1
                            }
                            x2={
                              (300 * current.minimumSize) /
                                Math.max(
                                  current.seated,
                                  current.minimumSize,
                                  1,
                                ) -
                              1
                            }
                            y1="0"
                            y2="24"
                            stroke="var(--text-primary)"
                            strokeWidth="2"
                          />
                        </svg>
                      ) : null}
                      <p className="type-body-small">
                        {current.threshold === null
                          ? t('missing')
                          : t('threshold', {
                              value:
                                current.threshold === 2 / 3
                                  ? t('twoOfThree')
                                  : percent(current.threshold * 100),
                            })}
                      </p>
                    </div>
                  ) : undefined
                }
              />
            );
          const members = current?.members
            ?.slice()
            .sort(
              (a, b) =>
                a.termEnd - b.termEnd ||
                a.coldCredential.localeCompare(b.coldCredential),
            );
          const list = members?.length ? (
            <ul className="divide-border-subtle divide-y">
              {members.map((m) => (
                <li key={m.coldCredential} className="space-y-2 py-4">
                  {m.name ? (
                    <p className="type-label wrap-anywhere">{m.name}</p>
                  ) : null}
                  <ActionId
                    id={m.coldCredential}
                    copyLabel={t('copy', { credential: m.coldCredential })}
                    copiedMessage={t('copied')}
                  />
                  <div className="type-body-small text-text-secondary flex flex-col gap-1">
                    <p>{t('termEnd', { epoch: count(m.termEnd) })}</p>
                    <time
                      dateTime={epochBoundary(
                        m.termEnd,
                        calendar,
                      ).toISOString()}
                    >
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: 'long',
                        timeZone: 'UTC',
                      }).format(epochBoundary(m.termEnd, calendar))}
                    </time>
                    <p>
                      {t('epochsLeft', {
                        count: count(
                          Math.max(0, m.termEnd - (current?.epoch ?? end)),
                        ),
                      })}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="type-body-small">
              {members ? t('emptyMembers') : t('missing')}
            </p>
          );
          return (
            <ChartCard
              {...common}
              status={
                common.status === 'ready' && !members ? 'error' : common.status
              }
              kind="line"
              unit="count"
              series={[{ key: 'seated', label: t('seatedLabel') }]}
              rows={seatRows}
              chartContent={list}
              tableContent={list}
              sentence={() =>
                members?.length
                  ? t('termsSentence', {
                      count: count(
                        members.filter((m) => m.termEnd === members[0].termEnd)
                          .length,
                      ),
                      epoch: count(members[0].termEnd),
                    })
                  : t('emptyMembers')
              }
              stale={stale}
            />
          );
        },
      };
    }),
  };
}
