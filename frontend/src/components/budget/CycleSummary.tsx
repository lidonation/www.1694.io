'use client';

import { useId, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useNow } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { useCycleSummary } from '@/hooks/useCycleSummary';
import { cx } from '@/components/ui/classes';
import { fundingCycleQuery } from '@/hooks/useFundingCycle';
import { DateValue } from '@/components/formatting/Values';
import { Alert } from '@/components/ui/Alert';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { BUILDER_DAO_GROUP } from '@/lib/fundingGroups';
import { BudgetBar } from './BudgetBar';
import { FigureBySource } from './FigureBySource';
import { FigureStub } from './FigureStub';
import type {
  BudgetFigureValue,
  FigureSource,
  StubEntity,
} from './figures.types';
import type {
  Comparison,
  CycleFigure,
  CycleSummary,
  Returns,
} from '@/services/cycleSummary.types';
import { useSummaryTranslations } from './useSummaryTranslations';
import type english from '../../../messages/en.json';
type SummaryMessages = typeof english.cycleSummary;

/** The summary metrics the API compares by source; the keys a figure entity can attribute. */
export type SummaryMetric =
  | 'returned_ada'
  | 'distributed_ada'
  | 'awarded_ada'
  | 'lump_sum_ada'
  | 'awards_count';

type Context = {
  groupName: string;
  /** A visible heading, when the page shows more than one cycle. */
  title?: string;
  figureEntities?: Readonly<Partial<Record<SummaryMetric, StubEntity>>>;
  fallbackKind?: CycleSummary['kind'];
  cycleLabel?: string;
  steps?: readonly { key: string; label: string }[];
  /** The step-label read failed: the step card says so, the others stand. */
  stepsFailed?: boolean;
};
type Part = { key: keyof SummaryMessages; value: string | number };
type Card = {
  key: string;
  label: string;
  body: ReactNode;
  details?: ReactNode;
  /** Stub for a secondary figure the card's sentence needs but cannot have. */
  missing?: ReactNode;
  parts?: Part[];
  amount?: boolean;
  failed?: boolean;
};
// Spec 09: Cardano Builder DAO's award and distribution cards name the round.
const ROUND_LABELLED_GROUPS = new Set([BUILDER_DAO_GROUP]);

export function hasFailure(value: unknown): boolean {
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

export function SummaryFigure({
  figure,
  metric,
  comparison,
  amount = false,
  groupName,
  groupReports = false,
  entity,
  showSource,
}: {
  figure: CycleFigure<string | number>;
  metric: string;
  showSource?: boolean;
  comparison?: Comparison;
  groupReports?: boolean;
  entity?: StubEntity;
  amount?: boolean;
  groupName: string;
}) {
  const t = useSummaryTranslations();
  const reports =
    comparison?.reports.map(({ figure: report }) => ({
      id: `${report.source.url}|${report.source.readAt}|${report.source.name}|${report.value}`,
      label: report.source.name,
      readAt: report.source.readAt,
      value: reportedValue(report.value, amount),
    })) ?? [];
  if (!('value' in figure))
    return (
      <>
        {figure.state === 'failed' ? (
          <>
            <span className="type-title-lg">—</span>
            <p>{t('failed')}</p>
          </>
        ) : (
          <>
            <FigureStub
              metric={metric}
              entity={entity}
              destination="profile"
              state={
                figure.state === 'not published'
                  ? 'not-published'
                  : 'not-imported'
              }
            />
            <p className="type-caption text-text-secondary">{figure.reason}</p>
          </>
        )}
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
      showSource={showSource}
      chainLabel={showSource ? primary.label : undefined}
    />
  );
}

function SummaryBar({ parts, amount }: { parts: Part[]; amount?: boolean }) {
  const t = useSummaryTranslations();
  return (
    <BudgetBar
      parts={parts.map((part) => ({ ...part, label: t(part.key) }))}
      amount={amount}
    />
  );
}

export function CycleSummaryRegion({
  group,
  cycle,
  retryOnMount,
  ...context
}: Context & {
  group?: string;
  cycle?: string;
  /** False when the parent reads the same summary and shows this once it settled. */
  retryOnMount?: boolean;
}) {
  const query = useCycleSummary(group, cycle, retryOnMount);
  const t = useSummaryTranslations();
  const needsSteps =
    query.data?.kind === 'open-per-proposal' && !context.steps?.length;
  const base = fundingCycleQuery(group, cycle);
  const metadata = useQuery({
    ...base,
    enabled: Boolean(base.enabled && needsSteps),
  });
  return (
    <>
      {query.isError && (
        <Alert kind="danger" title={t('unavailableTitle')}>
          {t('unavailableBody')}
        </Alert>
      )}
      <CycleSummaryCards
        {...context}
        steps={
          context.steps?.length ? context.steps : metadata.data?.cycle.steps
        }
        stepsFailed={needsSteps && metadata.isError}
        data={query.data}
        loading={
          Boolean(group && cycle) &&
          (query.isPending || (needsSteps && metadata.isPending))
        }
        error={query.isError}
      />
    </>
  );
}

export function CycleSummaryCards({
  data,
  loading = false,
  error = false,
  groupName,
  figureEntities,
  cycleLabel,
  fallbackKind,
  steps = [],
  stepsFailed = false,
  embedded = false,
  title,
}: Context & {
  data?: CycleSummary;
  loading?: boolean;
  error?: boolean;
  embedded?: boolean;
}) {
  const t = useSummaryTranslations();
  const locale = useLocale();
  const now = useNow({ updateInterval: 60_000 }).getTime();
  const id = useId();
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const ada = (lovelace: string) => ({ lovelace, context: 'signing' }) as const;
  const compare = (metric: SummaryMetric) =>
    data?.bySource.find((row) => row.metric === metric);
  const figure = (
    value: CycleFigure<string | number>,
    label: string,
    metric?: SummaryMetric,
    amount = false,
  ) => (
    <SummaryFigure
      figure={value}
      metric={label}
      groupName={groupName}
      entity={metric ? figureEntities?.[metric] : undefined}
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
          {t.rich('returnedSentence', {
            count: value.value.transactions.length,
            ...moneyValues({ amount: ada(value.value.amount) }),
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
        missing: missingDetail(reached.submitted, t('submissions')),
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
        missing: missingDetail(payments.awarded, t('awardedSource')),
        details: (
          <>
            {'value' in payments.paid && 'value' in payments.awarded && (
              <p>
                {t.rich('paymentsSentence', {
                  ...moneyValues({
                    paid: ada(payments.paid.value),
                    awarded: ada(payments.awarded.value),
                  }),
                })}
              </p>
            )}
            {'value' in payments.awarded && !('value' in payments.paid) && (
              <p>
                {t.rich('awardedSentence', {
                  ...moneyValues({ awarded: ada(payments.awarded.value) }),
                })}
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
  } else if (data?.kind === 'historical-record') {
    const { pot, paid, withdrawals } = data.cards;
    const reserves = pot === 'reserves';
    const paidLabel = t(reserves ? 'paidFromReserves' : 'withdrawnAmount');
    cards = [
      {
        key: 'withdrawn',
        label: paidLabel,
        body: figure(paid, paidLabel, undefined, true),
        failed: hasFailure(paid),
        details: reserves && <p>{t('notInTreasury')}</p>,
      },
      {
        key: 'withdrawals',
        label: t('withdrawals'),
        body: figure(withdrawals, t('withdrawals')),
        failed: hasFailure(withdrawals),
        // The reserves paid the only test, in October 2021.
        details: reserves && <p>{t('testNotCounted')}</p>,
      },
    ];
  } else if (data?.kind === 'lump-sum') {
    const c = data.cards;
    const lump = c.lumpSum;
    const action = 'value' in lump.action ? lump.action.value : undefined;
    const awards = c.awards;
    const paid = c.distribution;
    const round = ROUND_LABELLED_GROUPS.has(data.group)
      ? cycleLabel
      : undefined;
    cards = [
      {
        key: 'received',
        label: t('received'),
        body: figure(lump.received, t('received'), 'lump_sum_ada', true),
        failed: hasFailure(lump),
        details: (
          <>
            {action ? (
              <p>
                {t.rich('actionDate', {
                  date: () => <DateValue hideEpoch value={action.enactedOn} />,
                })}
              </p>
            ) : (
              missingDetail(lump.action, t('action'))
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
                      'value' in lump.vote
                        ? lump.vote.value.tallies.find(
                            (row) => row.body === body,
                          )
                        : undefined;
                    return (
                      <li key={body}>
                        {tally?.yesPercentage !== null &&
                        tally?.yesPercentage !== undefined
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
        missing: missingDetail(awards.applications, t('applications')),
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
        missing: missingDetail(paid.received, t('received')),
        details: 'value' in paid.distributed && 'value' in paid.received && (
          <p>
            {t.rich('distributedSentence', {
              ...moneyValues({
                amount: ada(paid.distributed.value),
                received: ada(paid.received.value),
              }),
            })}
          </p>
        ),
        amount: true,
        // One round's payout says nothing about what is left: other rounds spend the same lump sum.
        parts:
          !round &&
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
        missing: missingDetail(c.submissions.requested, t('requested')),
        details: 'value' in c.submissions.count &&
          'value' in c.submissions.requested && (
            <p>
              {t.rich('submittedSentence', {
                count: count(c.submissions.count.value),
                ...moneyValues({ amount: ada(c.submissions.requested.value) }),
              })}
            </p>
          ),
      },
      {
        key: 'step',
        label: t('step'),
        failed: hasFailure(step) || stepsFailed,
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
        missing: missingDetail(limit.limit, t('limit')),
        details: 'value' in limit.requested && 'value' in limit.limit && (
          <>
            <p>
              {t.rich('limitSentence', {
                ...moneyValues({
                  amount: ada(limit.requested.value),
                  limit: ada(limit.limit.value),
                }),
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
                { key: 'requested', value: limit.requested.value },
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
  if (!cards.length) {
    let labels: (keyof SummaryMessages)[] = [
      'submissions',
      'step',
      'poll',
      'limit',
    ];
    if (fallbackKind === 'lump-sum')
      labels = ['received', 'awards', 'distributed', 'returned'];
    else if (fallbackKind === 'historical-record')
      labels = ['withdrawnAmount', 'withdrawals'];
    else if (fallbackKind === 'closed-per-proposal')
      labels = ['reached', 'outcome', 'payments', 'returned'];
    cards = labels.map((key) => ({
      key,
      label: t(key),
      body: <FigureStub metric={t(key)} state="not-imported" />,
    }));
  }
  const renderContent = (card: Card) => {
    if (loading) return <Skeleton className="h-24 w-full" />;
    if (error || card.failed)
      return (
        <>
          <span className="type-title-lg">—</span>
          <p className="type-body-small">{t('failed')}</p>
        </>
      );
    return (
      <>
        {card.body}
        <div className="type-body-small text-text-secondary gap-space-2 flex flex-col">
          {card.details}
          {card.missing}
        </div>
        {card.parts && <SummaryBar parts={card.parts} amount={card.amount} />}
      </>
    );
  };
  // When embedded, Cycle figures is the h2 for these card headings.
  const Title = embedded ? 'p' : 'h2';
  return (
    <section
      aria-labelledby={`${id}-title`}
      aria-busy={loading}
      className="min-w-0"
    >
      <Title
        id={`${id}-title`}
        className={title ? 'type-title-md mb-space-3' : 'sr-only'}
      >
        {title ?? t('region')}
      </Title>
      {loading && (
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
      )}
      <div
        data-cycle-summary-grid=""
        className={cx(
          'gap-space-4 tablet:grid-cols-2 grid min-w-0 grid-cols-1',
          !embedded && cards.length > 2 && 'desktop:grid-cols-4',
        )}
      >
        {cards.map((card) => (
          <article
            key={card.key}
            className="border-border-subtle bg-surface-raised p-space-4 gap-space-3 rounded-medium flex min-w-0 flex-col border wrap-anywhere"
          >
            <h3 className="type-title-sm text-text-secondary">{card.label}</h3>
            {renderContent(card)}
          </article>
        ))}
      </div>
    </section>
  );
}
