'use client';
import { useRef, useState, type ReactNode } from 'react';
import { useFormatter, useLocale } from 'next-intl';
import { ChartCard } from '@/components/charts/ChartCard';
import type {
  ChartKind,
  ChartRow,
  ChartSeries,
} from '@/components/charts/chart.types';
import { Table } from '@/components/ui/Table';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { InfoBubble } from '@/components/ui/InfoBubble';
import { StatePanel } from '@/components/ui/StatePanel';
import { ExplorerLink, ExternalLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { PATHS } from '@/constants/paths';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import type { AnalyticsContent, AnalyticsView } from './analytics.types';
import type {
  AnalyticsPart,
  TreasuryAnalytics as Response,
  TreasuryDonation,
} from './treasury.types';
import {
  limitProgress,
  lovelaceRatio,
  lovelaceTotal,
  toLovelace,
  treasuryFigures,
  treasuryRows,
} from './treasuryModel';
import { useTreasuryTranslations } from './useTreasuryTranslations';
import { seriesColors } from '@/components/charts/SeriesMark';

type T = ReturnType<typeof useTreasuryTranslations>;
type Part = AnalyticsPart<unknown>;
const CARD_IDS = [
  'balance',
  'flow',
  'withdrawals',
  'requested',
  'limit',
  'donations',
  'reserves',
  'deposits',
  'groups',
] as const;
type CardId = (typeof CARD_IDS)[number];
const DEFINITIONS = [
  ['d1', 'd1b'],
  ['d2', 'd2b'],
  ['d3', 'd3b'],
  ['d4', 'd4b'],
  ['d5', 'd5b'],
  ['d6', 'd6b'],
] as const;
// Donation evidence shows this many rows until the reader asks for all.
const DONATION_PREVIEW_ROWS = 6;

/** Lovelace as ada; `full` is the exact signing format used in tables and lists. */
function useTreasuryMoney() {
  const locale = useLocale();
  return (value: string | null, full = false) =>
    adaValue(
      lovelaceAdaValue(value),
      locale,
      full ? 'full' : 'short',
      full ? 'signing' : 'headline',
    );
}

function sourceLine(part: Part, t: T) {
  return t('source', {
    source: part.source.name,
    from: part.onRecordFrom ?? t('unknown'),
    updated: part.source.latestEpoch ?? t('unknown'),
  });
}

export function useTreasuryContent(
  data: Response | undefined,
  retry: () => void,
): AnalyticsContent {
  const t = useTreasuryTranslations();
  const money = useTreasuryMoney();
  const figures = data ? treasuryFigures(data) : null;
  const definitions = DEFINITIONS.map(([term, description]) => ({
    term: t(term),
    description: t(description),
  }));
  return {
    figures: [
      {
        label: t('keyBalance'),
        value: money(figures?.balance ?? null),
        detail: money(figures?.change ?? null),
      },
      { label: t('keyChange'), value: money(figures?.change ?? null) },
      {
        label: t('keyWithdrawn'),
        value: money(figures?.withdrawn ?? null),
        detail:
          figures?.count === null || figures?.count === undefined
            ? undefined
            : t('count', { count: figures.count }),
      },
      { label: t('keyDonated'), value: money(figures?.donated ?? null) },
    ],
    definitions,
    charts: CARD_IDS.map((id) => ({
      id: `treasury-${id}`,
      title: t(id),
      unit: t('epochUnit'),
      source: `treasury-${id}`,
      firstEpoch: 0,
      render: ({ view }) =>
        data ? (
          <TreasuryCard id={id} data={data} view={view} retry={retry} />
        ) : null,
    })),
  };
}

export function TreasuryCard({
  id,
  data,
  view,
  retry,
}: {
  id: CardId;
  data: Response;
  view: AnalyticsView;
  retry: () => void;
}) {
  const t = useTreasuryTranslations();
  const format = useFormatter();
  const money = useTreasuryMoney();
  const pots = data.pots.data ?? [];
  const last = pots.find((p) => p.epoch === data.period.to);
  const figures = treasuryFigures(data);
  const series = (
    key: string,
    label: string,
    derived = false,
  ): ChartSeries => ({ key, label, derived });
  const rows = <P extends { epoch: number }>(
    points: readonly P[],
    keys: readonly (keyof P & string)[],
  ) => treasuryRows(points, data.network, keys);
  const definitionKeys = {
    reserves: 'd3b',
    deposits: 'depositsDefinition',
    flow: 'd4b',
  } as const;
  const definitionKey =
    id in definitionKeys
      ? definitionKeys[id as keyof typeof definitionKeys]
      : 'd2b';
  const plotLabels: Partial<Record<CardId, string>> = {
    flow: t('in'),
    withdrawals: t('enactedEpoch'),
  };
  const plot = (
    part: Part,
    kind: ChartKind,
    points: ChartRow[],
    keys: ChartSeries[],
    sentence: string,
    children?: ReactNode,
    {
      embedded = false,
      title = t(id),
      stepped = false,
      // Off when an embedded plot repeats its parent card's part.
      notice = true,
    }: {
      embedded?: boolean;
      title?: string;
      stepped?: boolean;
      notice?: boolean;
    } = {},
  ) => (
    <ChartCard
      title={title}
      kind={kind}
      unit="ada"
      unitDescription={t(
        id === 'balance' || id === 'reserves' || id === 'deposits'
          ? 'endUnit'
          : 'epochUnit',
      )}
      definition={t(definitionKey)}
      definitionsHref="#analytics-definitions"
      source={part.source.name}
      onRecordFrom={part.onRecordFrom ?? data.period.from}
      updatedEpoch={part.source.latestEpoch ?? data.period.to}
      period={data.period}
      rows={points}
      series={keys}
      view={view}
      onRetry={retry}
      status={part.status === 'unavailable' ? 'error' : 'ready'}
      stale={
        part.source.latestEpoch !== null &&
        part.source.latestEpoch < data.period.to
      }
      sentence={() => sentence}
      embedded={embedded}
      stepped={stepped}
      plotLabel={embedded ? undefined : plotLabels[id]}
      sourceCaption={sourceLine(part, t)}
    >
      {notice ? <PartNotice part={part} t={t} /> : null}
      {children}
    </ChartCard>
  );
  if (id === 'balance')
    return plot(
      data.pots,
      'line',
      rows(pots, ['balance']),
      [series('balance', t('balance'))],
      t('balanceSentence', {
        amount: money(figures.balance),
        epoch: data.period.to,
        from: data.period.from,
        change: money(figures.change),
      }),
    );
  if (id === 'reserves')
    return plot(
      data.pots,
      'line',
      rows(pots, ['reserves']),
      [series('reserves', t('reserves'))],
      t('reservesSentence', {
        amount: money(last?.reserves ?? null),
        epoch: data.period.to,
      }),
    );
  if (id === 'deposits')
    return plot(
      data.pots,
      'bands',
      rows(pots, ['depositsStake', 'depositsDrep', 'depositsProposal']),
      [
        series('depositsStake', t('stake')),
        series('depositsDrep', t('drep')),
        series('depositsProposal', t('proposal')),
      ],
      t('depositsSentence', {
        amount: money(
          last
            ? lovelaceTotal([
                last.depositsStake,
                last.depositsDrep,
                last.depositsProposal,
              ])
            : null,
        ),
        epoch: data.period.to,
      }),
    );
  if (id === 'flow') {
    const income = data.income.data ?? [];
    const out = data.out.data ?? [];
    return plot(
      data.income,
      'bars',
      rows(income, ['fromReserves', 'fromFees', 'donations']),
      [
        series('fromReserves', t('fromReserves'), true),
        series('fromFees', t('fromFees'), true),
        series('donations', t('donationSeries')),
      ],
      t('flowSentence', {
        income: money(
          data.income.status === 'complete'
            ? lovelaceTotal(
                income.flatMap((p) => [
                  p.fromReserves,
                  p.fromFees,
                  p.donations,
                ]),
              )
            : null,
        ),
        paid: money(
          data.out.status === 'complete'
            ? lovelaceTotal(out.map((p) => p.paid))
            : null,
        ),
      }),
      <>
        {plot(
          data.out,
          'bars',
          rows(out, ['paid']),
          [series('paid', t('paid'))],
          '',
          view === 'table' ? (
            <Table
              caption={t('out')}
              columns={[
                { key: 'epoch', header: t('epoch'), cell: (p) => p.epoch },
                ...(['unpaid', 'legacyTreasuryRewards'] as const).map(
                  (key) => ({
                    key,
                    header: t(key),
                    cell: (p: (typeof out)[number]) => money(p[key], true),
                  }),
                ),
              ]}
              rows={out}
              getRowKey={(p) => String(p.epoch)}
            />
          ) : null,
          { embedded: true, title: t('out') },
        )}
        {view === 'table' && income.some((p) => p.potTransfers !== '0') ? (
          <Table
            caption={t('potTransfers')}
            columns={[
              { key: 'epoch', header: t('epoch'), cell: (p) => p.epoch },
              {
                key: 'amount',
                header: t('potTransfers'),
                cell: (p) => money(p.potTransfers, true),
              },
            ]}
            rows={income.filter((p) => p.potTransfers !== '0')}
            getRowKey={(p) => String(p.epoch)}
          />
        ) : null}
      </>,
    );
  }
  if (id === 'withdrawals') {
    const wd = data.withdrawals.data;
    return plot(
      data.withdrawals,
      'bars',
      rows(wd?.series ?? [], ['amount']),
      [series('amount', t('enactedEpoch'))],
      t('withdrawalsSentence', {
        count: figures.count ?? '—',
        amount: money(figures.withdrawn),
        running: money(wd?.series.at(-1)?.runningTotal ?? null),
      }),
      plot(
        data.withdrawals,
        'line',
        rows(wd?.series ?? [], ['runningTotal']),
        [series('runningTotal', t('runningTotal'))],
        '',
        null,
        {
          embedded: true,
          title: t('runningTotal'),
          stepped: true,
          notice: false,
        },
      ),
    );
  }
  if (id === 'donations')
    return plot(
      data.donations,
      'bars',
      rows(data.donations.data?.series ?? [], ['amount']),
      [series('amount', t('donationSeries'))],
      t('donationsSentence', { amount: money(figures.donated) }),
      view === 'table' && data.donations.data ? (
        <DonationRows rows={data.donations.data.rows} />
      ) : null,
    );
  if (id === 'requested') {
    const wd = data.withdrawals.data;
    const items = wd
      ? ([
          ['requestedAll', wd.requested],
          ['enacted', wd.enacted],
          ['inVoting', wd.inVoting],
          ['expired', wd.expired],
          ...(wd.other.count ? [['other', wd.other]] : []),
        ] as const)
      : [];
    return (
      <FigureCard
        title={t(id)}
        unit={t('requestedUnit')}
        definition={t('d2b')}
        part={data.withdrawals}
        retry={retry}
        sentence={
          wd
            ? t('requestedSentence', {
                requested: money(wd.requested.amount),
                enacted: money(wd.enacted.amount),
                expired: money(wd.expired.amount),
              })
            : ''
        }
      >
        {wd ? (
          <>
            <div
              className="my-5 flex h-5 overflow-hidden rounded"
              aria-hidden="true"
            >
              {[wd.enacted, wd.inVoting, wd.expired, wd.other].map((p, i) => (
                <span
                  key={i}
                  style={{
                    width: `${(lovelaceRatio(p.amount, wd.requested.amount) ?? 0) * 100}%`,
                    background: seriesColors[i],
                  }}
                />
              ))}
            </div>
            <dl className="divide-border-subtle divide-y">
              {items.map(([label, p]) => (
                <div
                  key={label}
                  className="type-body-small flex flex-wrap justify-between gap-2 py-3"
                >
                  <dt>{t(label as 'enacted')}</dt>
                  <dd className="font-mono">
                    {money(p.amount, true)} · {p.count} {t('actions')}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
      </FigureCard>
    );
  }
  if (id === 'limit') {
    const limit = data.netChangeLimit.data;
    const progress = limit ? limitProgress(limit) : null;
    const action = limit ? recordHandoff(limit.url, 'GovTool') : undefined;
    const limitAmount = toLovelace(limit?.amount);
    const withdrawn = toLovelace(limit?.withdrawn);
    const readOn = limit ? new Date(limit.readAt) : null;
    return (
      <FigureCard
        title={t(id)}
        unit={
          limit
            ? t('limitUnit', { from: limit.firstEpoch, to: limit.lastEpoch })
            : t('epochUnit')
        }
        definition={t('d5b')}
        part={data.netChangeLimit}
        curated
        retry={retry}
        sentence={
          limit && progress
            ? t('limitSentence', {
                withdrawn: money(limit.withdrawn),
                limit: money(limit.amount),
                passed: progress.passed,
                epochs: progress.span,
              })
            : ''
        }
      >
        {limit && progress ? (
          <div className="gap-space-4 my-4 grid">
            <p className="type-title-xl">{money(limit.withdrawn)}</p>
            <RatioBar label={t('withdrawnSoFar')} ratio={progress.withdrawn} />
            <RatioBar label={t('epochsPassed')} ratio={progress.epochs} />
            <dl>
              {(
                [
                  ['limitAmount', limit.amount],
                  ['withdrawnSoFar', limit.withdrawn],
                  [
                    'left',
                    limitAmount === null || withdrawn === null
                      ? null
                      : String(limitAmount - withdrawn),
                  ],
                ] as const
              ).map(([label, amount]) => (
                <div
                  key={label}
                  className="type-body-small flex flex-wrap justify-between gap-2 py-2"
                >
                  <dt>{t(label)}</dt>
                  <dd className="font-mono">{money(amount, true)}</dd>
                </div>
              ))}
            </dl>
            {!limit.inForce ? (
              <p className="type-body-small text-status-warning">
                {t('notInForce')}
              </p>
            ) : null}
            {limitAmount !== null &&
            withdrawn !== null &&
            withdrawn > limitAmount ? (
              <p className="type-body-small text-status-warning">
                {t('overLimit')}
              </p>
            ) : null}
            <p className="type-caption text-text-secondary">
              {t('limitSource', {
                date:
                  readOn && !Number.isNaN(readOn.getTime())
                    ? format.dateTime(readOn, {
                        dateStyle: 'long',
                        timeZone: 'UTC',
                      })
                    : limit.readAt,
              })}
            </p>
            {action ? (
              <ExternalLink label={t('readAction')} handoff={action} />
            ) : null}
          </div>
        ) : null}
      </FigureCard>
    );
  }
  const group = data.byGroup.data;
  const linked = group
    ? lovelaceTotal(group.groups.map((g) => g.amount))
    : null;
  const groups = group
    ? [
        ...group.groups,
        { slug: '', name: t('noGroup'), ...group.noGroupLinked },
      ]
    : [];
  const maximum = String(
    groups.reduce((max, g) => {
      const amount = toLovelace(g.amount);
      return amount !== null && amount > max ? amount : max;
    }, BigInt(0)),
  );
  return (
    <FigureCard
      title={t(id)}
      unit={t('groupUnit')}
      definition={t('d2b')}
      part={data.byGroup}
      curated
      retry={retry}
      sentence={
        group
          ? t('groupsSentence', {
              linked: money(linked),
              total: money(group.total),
            })
          : ''
      }
    >
      <ul className="my-4 grid gap-5">
        {groups.map((g) => (
          <li key={g.slug} className="grid gap-2">
            <div className="type-body-small flex flex-wrap justify-between gap-2">
              {g.slug ? (
                <Link href={PATHS.mbosGroup(g.slug)}>{g.name}</Link>
              ) : (
                <span>{g.name}</span>
              )}
              <span className="font-mono">{money(g.amount, true)}</span>
            </div>
            <RatioBar
              label={g.name}
              showLabel={false}
              ratio={lovelaceRatio(g.amount, maximum) ?? 0}
            />
          </li>
        ))}
      </ul>
    </FigureCard>
  );
}

function RatioBar({
  label,
  ratio,
  showLabel = true,
}: {
  label: string;
  ratio: number | null;
  showLabel?: boolean;
}) {
  return (
    <div>
      {showLabel ? (
        <p className="type-caption text-text-secondary">{label}</p>
      ) : null}
      {ratio === null ? (
        <p>—</p>
      ) : (
        <>
          <meter
            min={0}
            max={1}
            value={ratio}
            aria-label={label}
            className="sr-only"
          />
          <div
            className="bg-surface-sunken border-border-control h-3 overflow-hidden rounded border"
            aria-hidden="true"
          >
            <div
              className="bg-action-primary h-full"
              style={{ width: `${ratio * 100}%` }}
            />
          </div>
        </>
      )}
    </div>
  );
}
function PartNotice({ part, t }: { part: Part; t: T }) {
  return part.status === 'partial' ? (
    <p className="type-body-small text-status-warning mt-3">
      {t('partial', { reasons: part.reasons.join(' · ') })}
    </p>
  ) : null;
}
function FigureCard({
  title,
  unit,
  definition,
  part,
  sentence,
  children,
  curated,
  retry,
}: {
  title: string;
  unit: string;
  definition: string;
  part: Part;
  sentence: string;
  children: ReactNode;
  curated?: boolean;
  retry: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const t = useTreasuryTranslations();
  return (
    <div
      ref={ref}
      data-chart-card
      className="bg-surface-raised border-border-subtle rounded-medium text-text-primary min-w-0 border p-4 md:p-5"
    >
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h3 className="type-title-sm min-w-0 wrap-anywhere">{title}</h3>
        <InfoBubble title={title} label={t('about', { title })} cardRef={ref}>
          {definition}{' '}
          <a
            href="#analytics-definitions"
            className="text-action-primary underline"
          >
            {t('definitions')}
          </a>
        </InfoBubble>
      </div>
      <p className="type-caption text-text-secondary">{unit}</p>
      {curated ? (
        <div className="mt-2">
          <Badge kind="neutral" outlined mark="ring">
            {t('curated')}
          </Badge>
        </div>
      ) : null}
      {part.status === 'unavailable' ? (
        <StatePanel
          title={t('unavailable', { source: part.source.name })}
          actions={[{ children: t('retry'), onClick: retry }]}
        >
          {part.reasons.join(' · ')}
        </StatePanel>
      ) : (
        <>
          {children}
          <p className="type-body-small mt-3">{sentence}</p>
        </>
      )}
      <PartNotice part={part} t={t} />
      <p className="type-caption text-text-secondary border-border-subtle mt-4 border-t pt-3 wrap-anywhere">
        {sourceLine(part, t)}
      </p>
    </div>
  );
}
function DonationRows({ rows }: { rows: TreasuryDonation[] }) {
  const t = useTreasuryTranslations();
  const money = useTreasuryMoney();
  const [all, setAll] = useState(false);
  if (!rows.length)
    return <p className="type-body-small mt-4">{t('noDonations')}</p>;
  return (
    <div className="mt-4 grid gap-3">
      <Table
        caption={t('donations')}
        rows={all ? rows : rows.slice(0, DONATION_PREVIEW_ROWS)}
        getRowKey={(r) => r.reference}
        renderCard={(r) => (
          <dl className="grid gap-2">
            {donationCells(r, t, money).map(([label, value]) => (
              <div key={label}>
                <dt className="type-caption text-text-secondary">{label}</dt>
                <dd className="type-body-small wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        columns={[
          { key: 'epoch', header: t('epoch'), cell: (r) => r.epoch },
          {
            key: 'tx',
            header: t('transaction'),
            cell: (r) => <DonationTransaction row={r} />,
          },
          {
            key: 'amount',
            header: t('amount'),
            cell: (r) => money(r.amount, true),
          },
          {
            key: 'address',
            header: t('address'),
            cell: (r) => (
              <span className="break-all">
                {r.payingAddresses?.map((a) => a.address).join(', ') ||
                  t('addressUnknown')}
              </span>
            ),
          },
          {
            key: 'kind',
            header: t('kind'),
            cell: (r) =>
              t(r.kind === 'donation' ? 'donationKind' : 'depositKind'),
          },
        ]}
      />
      {rows.length > DONATION_PREVIEW_ROWS && !all ? (
        <Button variant="secondary" onClick={() => setAll(true)}>
          {t('showRows', { count: rows.length })}
        </Button>
      ) : null}
    </div>
  );
}
function DonationTransaction({ row }: { row: TreasuryDonation }) {
  return (
    <ExplorerLink
      kind="transaction"
      id={row.transaction}
      label={row.transaction}
    >
      <span className="font-mono break-all">
        {row.transaction.slice(0, 12)}…{row.transaction.slice(-8)}
      </span>
    </ExplorerLink>
  );
}
function donationCells(
  row: TreasuryDonation,
  t: T,
  money: ReturnType<typeof useTreasuryMoney>,
): [string, ReactNode][] {
  return [
    [t('epoch'), row.epoch],
    [t('transaction'), <DonationTransaction key="tx" row={row} />],
    [t('amount'), money(row.amount, true)],
    [
      t('address'),
      row.payingAddresses?.map((a) => a.address).join(', ') ||
        t('addressUnknown'),
    ],
    [t('kind'), t(row.kind === 'donation' ? 'donationKind' : 'depositKind')],
  ];
}
