'use client';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useLocale } from 'next-intl';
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
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import type { AnalyticsContent, AnalyticsView } from './analytics.types';
import type {
  AnalyticsPart,
  TreasuryAnalytics as Response,
  TreasuryDonation,
} from './treasury.types';
import { treasuryFigures, treasuryRows, limitProgress } from './treasuryModel';
import { useTreasuryTranslations } from './useTreasuryTranslations';
import { seriesColors } from '@/components/charts/SeriesMark';

type T = ReturnType<typeof useTreasuryTranslations>;
type Part = AnalyticsPart<unknown>;
const total = (values: readonly (string | null)[]) =>
  values.some((v) => v === null)
    ? null
    : String(values.reduce<bigint>((sum, v) => sum + BigInt(v!), BigInt(0)));

export function useTreasuryContent(
  data: Response | undefined,
  retry: () => void,
): AnalyticsContent {
  const t = useTreasuryTranslations();
  const locale = useLocale();
  const money = (value: string | null, full = false) =>
    adaValue(
      lovelaceAdaValue(value),
      locale,
      full ? 'full' : 'short',
      full ? 'signing' : 'headline',
    );
  const figures = data ? treasuryFigures(data) : null;
  const definitions = [1, 2, 3, 4, 5, 6].map((n) => ({
    term: t(`d${n}` as 'd1'),
    description: t(`d${n}b` as 'd1b'),
  }));
  const ids = [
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
    charts: ids.map((id) => ({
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

type CardId =
  | 'balance'
  | 'flow'
  | 'withdrawals'
  | 'requested'
  | 'limit'
  | 'donations'
  | 'reserves'
  | 'deposits'
  | 'groups';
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
  const locale = useLocale();
  const money = (value: string | null) =>
    adaValue(lovelaceAdaValue(value), locale, 'short', 'headline');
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
  const plot = (
    part: Part,
    kind: ChartKind,
    points: ChartRow[],
    keys: ChartSeries[],
    sentence: string,
    children?: ReactNode,
    embedded = false,
    title = t(id),
    stepped = false,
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
      definition={t(
        id === 'reserves'
          ? 'd3b'
          : id === 'deposits'
            ? 'depositsDefinition'
            : id === 'flow'
              ? 'd4b'
              : 'd2b',
      )}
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
      plotLabel={
        !embedded && id === 'flow'
          ? t('in')
          : !embedded && id === 'withdrawals'
            ? t('enactedEpoch')
            : undefined
      }
      sourceCaption={t('source', {
        source: part.source.name,
        from: part.onRecordFrom ?? t('unknown'),
        updated: part.source.latestEpoch ?? t('unknown'),
      })}
    >
      <PartNotice part={part} t={t} />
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
            ? total([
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
            ? total(
                income.flatMap((p) => [
                  p.fromReserves,
                  p.fromFees,
                  p.donations,
                ]),
              )
            : null,
        ),
        paid: money(
          data.out.status === 'complete' ? total(out.map((p) => p.paid)) : null,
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
                    cell: (p: (typeof out)[number]) => (
                      <FullMoney value={p[key]} />
                    ),
                  }),
                ),
              ]}
              rows={out}
              getRowKey={(p) => String(p.epoch)}
            />
          ) : null,
          true,
          t('out'),
        )}
        {view === 'table' &&
        income.some(
          (p) => p.epoch < (data.network === 'preview' ? 646 : 507),
        ) ? (
          <Table
            caption={t('potTransfers')}
            columns={[
              { key: 'epoch', header: t('epoch'), cell: (p) => p.epoch },
              {
                key: 'amount',
                header: t('potTransfers'),
                cell: (p) => <FullMoney value={p.potTransfers} />,
              },
            ]}
            rows={income.filter(
              (p) => p.epoch < (data.network === 'preview' ? 646 : 507),
            )}
            getRowKey={(p) => String(p.epoch)}
          />
        ) : null}
      </>,
      false,
      t('flow'),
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
        count: wd?.period.count ?? '—',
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
        true,
        t('runningTotal'),
        true,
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
                    width: `${BigInt(wd.requested.amount) === BigInt(0) ? 0 : Number((BigInt(p.amount) * BigInt(10000)) / BigInt(wd.requested.amount)) / 100}%`,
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
                    <FullMoney value={p.amount} /> · {p.count} {t('actions')}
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
          limit
            ? t('limitSentence', {
                withdrawn: money(limit.withdrawn),
                limit: money(limit.amount),
                passed: Math.max(
                  0,
                  Math.min(limit.lastEpoch, limit.throughEpoch) -
                    limit.firstEpoch,
                ),
                epochs: limit.lastEpoch - limit.firstEpoch,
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
                    limit.withdrawn === null
                      ? null
                      : String(BigInt(limit.amount) - BigInt(limit.withdrawn)),
                  ],
                ] as const
              ).map(([label, amount]) => (
                <div
                  key={label}
                  className="type-body-small flex flex-wrap justify-between gap-2 py-2"
                >
                  <dt>{t(label)}</dt>
                  <dd className="font-mono">
                    <FullMoney value={amount} />
                  </dd>
                </div>
              ))}
            </dl>
            {!limit.inForce ? (
              <p className="type-body-small text-status-warning">
                {t('notInForce')}
              </p>
            ) : null}
            {limit.withdrawn !== null &&
            BigInt(limit.withdrawn) > BigInt(limit.amount) ? (
              <p className="type-body-small text-status-warning">
                {t('overLimit')}
              </p>
            ) : null}
            <p className="type-caption text-text-secondary">
              {t('limitSource', { date: limit.readAt })}
            </p>
            <ExternalLink
              label={t('readAction')}
              handoff={{
                href: limit.url,
                external: true,
                destination: 'Gov.tools',
                govtoolOnly: false,
              }}
            />
          </div>
        ) : null}
      </FigureCard>
    );
  }
  const group = data.byGroup.data;
  const linked = group ? total(group.groups.map((g) => g.amount)) : null;
  const groups = group
    ? [
        ...group.groups,
        { slug: '', name: t('noGroup'), ...group.noGroupLinked },
      ]
    : [];
  const maximum = groups.reduce(
    (max, g) => (BigInt(g.amount) > max ? BigInt(g.amount) : max),
    BigInt(0),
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
                <Link
                  href={`/cardano-mbos-groups/${encodeURIComponent(g.slug)}`}
                >
                  {g.name}
                </Link>
              ) : (
                <span>{g.name}</span>
              )}
              <span className="font-mono">
                <FullMoney value={g.amount} />
              </span>
            </div>
            <RatioBar
              label={g.name}
              showLabel={false}
              ratio={
                maximum === BigInt(0)
                  ? 0
                  : Number((BigInt(g.amount) * BigInt(1_000_000)) / maximum) /
                    1_000_000
              }
            />
          </li>
        ))}
      </ul>
    </FigureCard>
  );
}

function FullMoney({ value }: { value: string | null }) {
  const locale = useLocale();
  return adaValue(lovelaceAdaValue(value), locale, 'full', 'signing');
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
  const id = useId();
  const t = useTreasuryTranslations();
  return (
    <div
      ref={ref}
      data-chart-card
      className="bg-surface-raised border-border-subtle rounded-medium text-text-primary min-w-0 border p-4 md:p-5"
    >
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h3 id={id} className="type-title-sm min-w-0 wrap-anywhere">
          {title}
        </h3>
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
        {t('source', {
          source: part.source.name,
          from: part.onRecordFrom ?? t('unknown'),
          updated: part.source.latestEpoch ?? t('unknown'),
        })}
      </p>
    </div>
  );
}
function DonationRows({ rows }: { rows: TreasuryDonation[] }) {
  const t = useTreasuryTranslations();
  const [all, setAll] = useState(false);
  if (!rows.length)
    return <p className="type-body-small mt-4">{t('noDonations')}</p>;
  return (
    <div className="mt-4 grid gap-3">
      <Table
        caption={t('donations')}
        rows={rows.slice(0, all ? undefined : 6)}
        getRowKey={(r) => r.reference}
        renderCard={(r) => (
          <dl className="grid gap-2">
            {donationCells(r, t).map(([label, value]) => (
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
            cell: (r) => <FullMoney value={r.amount} />,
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
      {rows.length > 6 && !all ? (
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
function donationCells(row: TreasuryDonation, t: T): [string, ReactNode][] {
  return [
    [t('epoch'), row.epoch],
    [t('transaction'), <DonationTransaction key="tx" row={row} />],
    [t('amount'), <FullMoney key="amount" value={row.amount} />],
    [
      t('address'),
      row.payingAddresses?.map((a) => a.address).join(', ') ||
        t('addressUnknown'),
    ],
    [t('kind'), t(row.kind === 'donation' ? 'donationKind' : 'depositKind')],
  ];
}
