'use client';

import { useId, useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { createTranslator, useLocale, useMessages, useNow } from 'next-intl';
import { useCycleSummary } from '@/hooks/useCycleSummary';
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import { DateValue } from '@/components/formatting/Values';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { FigureBySource } from './FigureBySource';
import { FigureStub } from './FigureStub';
import type { BudgetFigureValue, FigureSource } from './figures.types';
import type {
  Comparison,
  CycleFigure,
  CycleSummary,
  Returns,
} from '@/services/cycleSummary.types';
import english from '../../../messages/cycle-summary.en.json';

type Context = {
  groupName: string;
  fallbackKind?: CycleSummary['kind'];
  cycleLabel?: string;
  steps?: readonly { key: string; label: string }[];
};
type Part = { key: keyof typeof english; value: string | number };
type Card = {
  key: string;
  label: string;
  body: ReactNode;
  details?: ReactNode;
  parts?: Part[];
  amount?: boolean;
  failed?: boolean;
};
const fills = [
  'none',
  'repeating-linear-gradient(45deg, transparent 0 3px, currentColor 3px 4px)',
  'radial-gradient(currentColor 1px, transparent 1px)',
  'repeating-linear-gradient(90deg, transparent 0 3px, currentColor 3px 4px)',
  'repeating-linear-gradient(0deg, transparent 0 3px, currentColor 3px 4px)',
];
const patterns = [
  'bg-action-primary border-action-primary',
  'border-action-primary bg-transparent border-dashed',
  'bg-border-control border-text-secondary',
  'border-text-primary bg-transparent border-dotted',
  'bg-border-subtle border-text-primary',
];

function useSummaryTranslations() {
  const locale = useLocale();
  const shared = useMessages();
  const overrides = shared.cycleSummary as Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}

function hasFailure(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  return (
    ('state' in value && value.state === 'failed') ||
    Object.values(value).some(hasFailure)
  );
}

function numeric(value: string | number, amount: boolean): BudgetFigureValue {
  return amount
    ? { kind: 'ada', lovelace: String(value) }
    : { kind: 'count', value: Number(value) };
}

function reportedValue(
  value: string | number,
  amount: boolean,
): BudgetFigureValue {
  if (typeof value === 'string') return { kind: 'quote', text: value };
  if (!amount) return numeric(value, false);
  const raw = Math.round(value * 1_000_000);
  return Number.isSafeInteger(raw) && raw >= 0
    ? numeric(String(raw), true)
    : { kind: 'quote', text: String(value) };
}

function SummaryFigure({
  figure,
  metric,
  comparison,
  amount = false,
  groupName,
  groupReports = false,
}: {
  figure: CycleFigure<string | number>;
  metric: string;
  comparison?: Comparison;
  groupReports?: boolean;
  amount?: boolean;
  groupName: string;
}) {
  const t = useSummaryTranslations();
  if (figure.state === 'failed')
    return (
      <>
        <span className="type-title-lg">—</span>
        <p>{t('failed')}</p>
      </>
    );
  const reports =
    comparison?.reports.map(({ figure: report }, index) => ({
      id: `report-${index}`,
      label: report.source.name,
      readAt: report.source.readAt,
      value: reportedValue(report.value, amount),
    })) ?? [];
  if (!('value' in figure))
    return (
      <>
        <FigureStub
          metric={metric}
          state={
            figure.state === 'not published' ? 'not-published' : 'not-imported'
          }
        />
        <p className="type-caption text-text-secondary">{figure.reason}</p>
        {comparison && (
          <FigureBySource
            metric={metric}
            groupName={groupName}
            groupReports={comparison.reportState !== 'group does not report'}
            reports={reports}
          />
        )}
      </>
    );
  const primary: FigureSource = {
    id: 'primary',
    label: figure.source.name,
    readAt: figure.source.readAt,
    value: numeric(figure.value, amount),
  };
  const measured = figure.state === 'measured';
  return (
    <FigureBySource
      metric={metric}
      groupName={groupName}
      chain={measured ? primary : undefined}
      groupReports={
        !measured ||
        (comparison
          ? comparison.reportState !== 'group does not report'
          : groupReports)
      }
      reports={measured ? reports : [primary, ...reports]}
      showAgreement
    />
  );
}

function SummaryBar({ parts, amount }: { parts: Part[]; amount?: boolean }) {
  const t = useSummaryTranslations();
  const locale = useLocale();
  const total = parts.reduce(
    (sum, part) => sum + BigInt(part.value),
    BigInt(0),
  );
  const text = (value: string | number) =>
    amount
      ? adaValue(lovelaceAdaValue(value), locale, 'full', 'signing')
      : new Intl.NumberFormat(locale).format(Number(value));
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      {total > BigInt(0) && (
        <div
          aria-hidden="true"
          className="border-border-control flex h-3 overflow-hidden rounded-sm border"
        >
          {parts.map((part, index) => (
            <span
              key={part.key}
              data-bar-part={part.key}
              className={`h-full border ${patterns[index % patterns.length]}`}
              style={{
                backgroundImage: fills[index % fills.length],
                backgroundSize: index === 2 ? '4px 4px' : undefined,
                width: `${Number((BigInt(part.value) * BigInt(10000)) / total) / 100}%`,
              }}
            />
          ))}
        </div>
      )}
      <ul className="gap-space-2 type-caption flex flex-col">
        {parts.map((part, index) => (
          <li key={part.key} className="gap-space-2 flex items-start">
            <span
              aria-hidden="true"
              className={`mt-1 h-3 w-3 shrink-0 border ${patterns[index % patterns.length]}`}
              style={{
                backgroundImage: fills[index % fills.length],
                backgroundSize: index === 2 ? '4px 4px' : undefined,
              }}
            />
            <span>
              {t(part.key)}: {text(part.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CycleSummaryRegion({
  group,
  cycle,
  ...context
}: Context & { group?: string; cycle?: string }) {
  const query = useCycleSummary(group, cycle);
  const needsSteps =
    query.data?.kind === 'open-per-proposal' && !context.steps?.length;
  const metadata = useQuery({
    queryKey: ['funding-cycle', group, cycle],
    enabled: Boolean(group && cycle && needsSteps),
    queryFn: async ({ signal }) => {
      const { data } = await axiosInstance.get<{
        cycle: { steps: { key: string; label: string }[] };
      }>(
        `/funding-groups/${encodeURIComponent(group!)}/cycles/${encodeURIComponent(cycle!)}`,
        { signal },
      );
      if (!Array.isArray(data.cycle?.steps))
        throw new Error('Cycle steps unavailable');
      return data;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return (
    <CycleSummaryCards
      {...context}
      steps={context.steps?.length ? context.steps : metadata.data?.cycle.steps}
      data={query.data}
      loading={
        Boolean(group && cycle) &&
        (query.isPending || (needsSteps && metadata.isPending))
      }
      error={query.isError || (needsSteps && metadata.isError)}
    />
  );
}

export function CycleSummaryCards({
  data,
  loading = false,
  error = false,
  groupName,
  cycleLabel,
  fallbackKind,
  steps = [],
}: Context & { data?: CycleSummary; loading?: boolean; error?: boolean }) {
  const t = useSummaryTranslations();
  const locale = useLocale();
  const now = useNow({ updateInterval: 60_000 }).getTime();
  const id = useId();
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const ada = (value: string) =>
    adaValue(lovelaceAdaValue(value), locale, 'full', 'signing');
  const compare = (metric: string) =>
    data?.bySource.find((row) => row.metric === metric);
  const figure = (
    value: CycleFigure<string | number>,
    label: string,
    metric?: string,
    amount = false,
  ) => (
    <SummaryFigure
      figure={value}
      metric={label}
      groupName={groupName}
      groupReports={data?.bySource.some(
        (row) => row.reportState !== 'group does not report',
      )}
      amount={amount}
      comparison={metric ? compare(metric) : undefined}
    />
  );
  const missingDetail = (value: CycleFigure<unknown>, metric: string) =>
    !('value' in value) && (
      <div className="gap-space-2 flex flex-col">
        <p>{metric}</p>
        <FigureStub
          metric={metric}
          state={
            value.state === 'not published' ? 'not-published' : 'not-imported'
          }
        />
      </div>
    );
  const returnedCard = (value: CycleFigure<Returns>): Card => ({
    key: 'returned',
    label: t('returned'),
    failed: hasFailure(value),
    body: figure(
      'value' in value ? { ...value, value: value.value.amount } : value,
      t('returned'),
      'returned_ada',
      true,
    ),
    details: 'value' in value && (
      <>
        <p>
          {t('returnedSentence', {
            amount: ada(value.value.amount),
            count: value.value.transactions.length,
          })}
        </p>
        <p>{value.value.scanned}</p>
      </>
    ),
  });
  let cards: Card[] = [];
  if (data?.kind === 'closed-per-proposal') {
    const c = data.cards;
    const reached = c.reachedChain;
    const outcomes = c.governanceOutcome;
    const payments = c.awardedAndDistributed;
    const distribution = payments.distribution;
    cards = [
      {
        key: 'reached',
        label: t('reached'),
        body: figure(reached.linked, t('reached')),
        failed: hasFailure(reached),
        details: 'value' in reached.linked && 'value' in reached.submitted && (
          <p>
            {t('reachedSentence', {
              linked: count(reached.linked.value),
              submitted: count(reached.submitted.value),
            })}
          </p>
        ),
        parts:
          'value' in reached.linked &&
          'value' in reached.submitted &&
          reached.submitted.value >= reached.linked.value
            ? [
                { key: 'linked', value: reached.linked.value },
                {
                  key: 'notLinked',
                  value: reached.submitted.value - reached.linked.value,
                },
              ]
            : undefined,
      },
      {
        key: 'outcome',
        label: t('outcome'),
        body:
          'value' in outcomes
            ? figure(
                { ...outcomes, value: outcomes.value.enacted },
                t('enacted'),
              )
            : figure(outcomes, t('outcome')),
        failed: hasFailure(outcomes),
        details: 'value' in outcomes && (
          <p>
            {t('outcomeSentence', {
              enacted: count(outcomes.value.enacted),
              notRatified: count(outcomes.value.notRatified),
              inVoting: count(outcomes.value.inVoting),
            })}
          </p>
        ),
        parts:
          'value' in outcomes
            ? (['enacted', 'notRatified', 'inVoting'] as const).map((key) => ({
                key,
                value: outcomes.value[key],
              }))
            : undefined,
      },
      {
        key: 'payments',
        label: t('payments'),
        body: (
          <>
            {!('value' in payments.paid) && (
              <p className="type-body-small">{t('paid')}</p>
            )}
            {figure(payments.paid, t('paid'), 'distributed_ada', true)}
          </>
        ),
        failed: hasFailure(payments),
        details: (
          <>
            {'value' in payments.paid && 'value' in payments.awarded && (
              <p>
                {t('paymentsSentence', {
                  paid: ada(payments.paid.value),
                  awarded: ada(payments.awarded.value),
                })}
              </p>
            )}
            {'value' in payments.awarded && !('value' in payments.paid) && (
              <p>
                {t('awardedSentence', { awarded: ada(payments.awarded.value) })}
              </p>
            )}
            {compare('awarded_ada')?.reportState === 'reported' && (
              <div>
                <p>{t('awardedSource')}</p>
                {figure(
                  payments.awarded,
                  t('awardedSource'),
                  'awarded_ada',
                  true,
                )}
              </div>
            )}
          </>
        ),
        amount: true,
        parts:
          'value' in distribution
            ? (
                [
                  'paid',
                  'scheduled',
                  'paused',
                  'cancelled',
                  'unmatched',
                ] as const
              ).map((key) => ({ key, value: distribution.value[key] }))
            : undefined,
      },
      returnedCard(c.returnedToTreasury),
    ];
  } else if (data?.kind === 'lump-sum') {
    const c = data.cards;
    const lump = c.lumpSum;
    const awards = c.awards;
    const paid = c.distribution;
    const round = data.group === 'cardano-builder-dao' ? cycleLabel : undefined;
    cards = [
      {
        key: 'received',
        label: t('received'),
        body: figure(lump.received, t('received'), 'lump_sum_ada', true),
        failed: hasFailure(lump),
        details: (
          <>
            {'value' in lump.action ? (
              <p>
                {t.rich('actionDate', {
                  date: () => (
                    <DateValue
                      hideEpoch
                      value={
                        'value' in lump.action
                          ? lump.action.value.enactedOn
                          : null
                      }
                    />
                  ),
                })}
              </p>
            ) : (
              figure(lump.action, t('action'))
            )}
            {'value' in lump.vote ? (
              <div>
                <p>{t('voteLabel')}</p>
                <ul>
                  {lump.vote.value.votingBodies.length === 0 && (
                    <li>
                      <FigureStub
                        metric={t('voteLabel')}
                        state="not-imported"
                      />
                    </li>
                  )}
                  {lump.vote.value.votingBodies.map((body) => {
                    const tally =
                      lump.vote.state !== 'failed' && 'value' in lump.vote
                        ? lump.vote.value.tallies.find(
                            (row) => row.body === body,
                          )
                        : undefined;
                    return (
                      <li key={body}>
                        {tally?.yesPercentage != null
                          ? t('vote', {
                              body: t(body),
                              percent: count(tally.yesPercentage),
                            })
                          : t('voteUnavailable', { body: t(body) })}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              figure(lump.vote, t('voteLabel'))
            )}
          </>
        ),
      },
      {
        key: 'awards',
        label: round ? t('awardsIn', { round }) : t('awards'),
        body: figure(awards.made, t('awards'), 'awards_count'),
        failed: hasFailure(awards),
        details: 'value' in awards.made && 'value' in awards.applications && (
          <p>
            {t('awardsSentence', {
              made: count(awards.made.value),
              applications: count(awards.applications.value),
            })}
          </p>
        ),
        parts:
          'value' in awards.made &&
          'value' in awards.applications &&
          awards.applications.value >= awards.made.value
            ? [
                { key: 'awards', value: awards.made.value },
                {
                  key: 'notAwarded',
                  value: awards.applications.value - awards.made.value,
                },
              ]
            : undefined,
      },
      {
        key: 'distributed',
        label: round ? t('distributedIn', { round }) : t('distributed'),
        body: figure(
          paid.distributed,
          t('distributed'),
          'distributed_ada',
          true,
        ),
        failed: hasFailure(paid.distributed) || hasFailure(paid.received),
        details: 'value' in paid.distributed && 'value' in paid.received && (
          <p>
            {t('distributedSentence', {
              amount: ada(paid.distributed.value),
              received: ada(paid.received.value),
            })}
          </p>
        ),
        amount: true,
        parts:
          'value' in paid.distributed &&
          'value' in paid.received &&
          BigInt(paid.received.value) >= BigInt(paid.distributed.value)
            ? [
                { key: 'distributed', value: paid.distributed.value },
                {
                  key: 'remaining',
                  value: (
                    BigInt(paid.received.value) - BigInt(paid.distributed.value)
                  ).toString(),
                },
              ]
            : undefined,
      },
      returnedCard(c.returnedToTreasury),
    ];
  } else if (data?.kind === 'open-per-proposal') {
    const c = data.cards;
    const step = c.currentStep;
    const poll = c.poll;
    const limit = c.requestLimit;
    const left =
      'value' in step
        ? Math.max(0, new Date(step.value.endsAt).getTime() - now)
        : 0;
    cards = [
      {
        key: 'submissions',
        label: t('submissions'),
        body: figure(c.submissions.count, t('submissions')),
        failed: hasFailure(c.submissions),
        details: 'value' in c.submissions.count &&
          'value' in c.submissions.requested && (
            <p>
              {t('submittedSentence', {
                count: count(c.submissions.count.value),
                amount: ada(c.submissions.requested.value),
              })}
            </p>
          ),
      },
      {
        key: 'step',
        label: t('step'),
        failed: hasFailure(step),
        body:
          'value' in step ? (
            <>
              <p className="type-title-lg">
                {steps.find((row) => row.key === step.value.key)?.label ??
                  t('stepLabelUnavailable')}
              </p>
              <p className="type-caption">
                {t.rich('source', {
                  source: step.source.name,
                  date: () => (
                    <DateValue hideEpoch value={step.source.readAt} />
                  ),
                })}
              </p>
            </>
          ) : (
            figure(step, t('step'))
          ),
        details: 'value' in step && (
          <>
            <p>
              {left > 0
                ? t('timeLeft', {
                    days: Math.floor(left / 86400000),
                    hours: Math.floor(left / 3600000) % 24,
                  })
                : t('stepEnded')}
            </p>
            <p>
              {t.rich('deadline', {
                date: () => <DateValue hideEpoch value={step.value.endsAt} />,
              })}
            </p>
          </>
        ),
      },
      {
        key: 'poll',
        label: t('poll'),
        failed: hasFailure(poll),
        body: figure(
          'value' in poll
            ? { ...poll, value: poll.value.aboveThreshold }
            : poll,
          t('poll'),
        ),
        details: 'value' in poll && (
          <p>
            {t('pollSentence', {
              count: count(poll.value.aboveThreshold),
              comparison: t(poll.value.comparison),
              threshold: count(poll.value.threshold),
            })}
          </p>
        ),
      },
      {
        key: 'limit',
        label: t('limit'),
        failed: hasFailure(limit),
        body: figure(limit.requested, t('limit'), undefined, true),
        details: 'value' in limit.requested && 'value' in limit.limit && (
          <>
            <p>
              {t('limitSentence', {
                amount: ada(limit.requested.value),
                limit: ada(limit.limit.value),
              })}
            </p>
            {BigInt(limit.requested.value) > BigInt(limit.limit.value) && (
              <p>{t('overLimit')}</p>
            )}
          </>
        ),
        amount: true,
        parts:
          'value' in limit.requested &&
          'value' in limit.limit &&
          BigInt(limit.limit.value) >= BigInt(limit.requested.value)
            ? [
                { key: 'submissions', value: limit.requested.value },
                {
                  key: 'remaining',
                  value: (
                    BigInt(limit.limit.value) - BigInt(limit.requested.value)
                  ).toString(),
                },
              ]
            : undefined,
      },
    ];
  }
  if (data) {
    const secondary =
      data.kind === 'closed-per-proposal'
        ? [
            missingDetail(data.cards.reachedChain.submitted, t('submissions')),
            null,
            missingDetail(
              data.cards.awardedAndDistributed.awarded,
              t('awardedSource'),
            ),
            null,
          ]
        : data.kind === 'lump-sum'
          ? [
              null,
              missingDetail(data.cards.awards.applications, t('applications')),
              missingDetail(data.cards.distribution.received, t('received')),
              null,
            ]
          : [
              missingDetail(data.cards.submissions.requested, t('requested')),
              null,
              null,
              missingDetail(data.cards.requestLimit.limit, t('limit')),
            ];
    cards = cards.map((card, index) => ({
      ...card,
      details: (
        <>
          {card.details}
          {secondary[index]}
        </>
      ),
    }));
  }
  if (!cards.length) {
    const labels =
      fallbackKind === 'lump-sum'
        ? (['received', 'awards', 'distributed', 'returned'] as const)
        : fallbackKind === 'closed-per-proposal'
          ? (['reached', 'outcome', 'payments', 'returned'] as const)
          : (['submissions', 'step', 'poll', 'limit'] as const);
    cards = labels.map((key) => ({
      key,
      label: t(key),
      body: <FigureStub metric={t(key)} state="not-imported" />,
    }));
  }
  return (
    <section
      aria-labelledby={`${id}-title`}
      aria-busy={loading}
      className="min-w-0"
    >
      <h2 id={`${id}-title`} className="sr-only">
        {t('region')}
      </h2>
      {loading && (
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
      )}
      <div
        data-cycle-summary-grid=""
        className="gap-space-4 desktop:grid-cols-4 tablet:grid-cols-2 grid min-w-0 grid-cols-1"
      >
        {cards.map((card) => (
          <article
            key={card.key}
            className="border-border-subtle bg-surface-raised p-space-4 gap-space-3 rounded-medium flex min-w-0 flex-col border wrap-anywhere"
          >
            <h3 className="type-title-sm text-text-secondary">{card.label}</h3>
            {loading ? (
              <Skeleton className="h-24 w-full" />
            ) : error || card.failed ? (
              <>
                <span className="type-title-lg">—</span>
                <p className="type-body-small">{t('failed')}</p>
              </>
            ) : (
              <>
                {card.body}
                <div className="type-body-small text-text-secondary gap-space-2 flex flex-col">
                  {card.details}
                </div>
                {card.parts && (
                  <SummaryBar parts={card.parts} amount={card.amount} />
                )}
              </>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
