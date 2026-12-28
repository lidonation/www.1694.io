'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { FigureBySource } from '@/components/budget/FigureBySource';
import { FigureStub } from '@/components/budget/FigureStub';
import { TreasuryContractRows } from '@/components/budget/TreasuryContracts';
import { AssetAmount } from '@/components/budget/TreasuryTracking';
import { useFigureTranslations } from '@/components/budget/useFigureTranslations';
import { useTrackingTranslations } from '@/components/budget/useTrackingTranslations';
import { DateValue } from '@/components/formatting/Values';
import { Badge } from '@/components/ui/Badge';
import { cx } from '@/components/ui/classes';
import { ExternalLink } from '@/components/ui/ExternalLink';
import type {
  FigureBySourceProps,
  StubEntity,
} from '@/components/budget/figures.types';
import { recordHandoff } from '@/lib/external/recordHandoff';
import type { EntityFunds, EntityFundsFigure } from '@/lib/entityProfile';

type Metric = 'awarded' | 'distributed' | 'returned';
type EntityFundsTokens = NonNullable<
  EntityFunds['sharedProjects']
>[number]['paid'];

/** Each payment record is its own report, so several can have the same name. */
const reportNames = (reports: readonly { name: string }[]) =>
  [...new Set(reports.map(({ name }) => name))].join(', ');

/** Actions received with another entity are left out of a total and named beside it. */
function ExcludesShared({ count }: { count?: number }) {
  const t = useTranslations('entityProfile.funds');
  if (!count) return null;
  return (
    <p className="type-body-small text-text-secondary" data-excludes-shared>
      {t('excludesShared', { count })}
    </p>
  );
}

/** Amounts in assets other than ada stand beside it and are never added to it. */
function Tokens({ tokens }: { tokens?: EntityFundsTokens }) {
  if (!tokens?.length) return null;
  return (
    <ul data-tokens className="type-title-lg">
      {tokens.map(({ ticker, amount }) => (
        <li key={ticker}>
          <AssetAmount asset={ticker} amount={amount} />
        </li>
      ))}
    </ul>
  );
}

/** The source and date of an amount that FigureBySource does not draw. */
function ReadFromChain({ readAt }: { readAt?: string }) {
  const t = useFigureTranslations();
  if (!readAt) return null;
  return (
    <p className="type-caption text-text-secondary">
      {t.rich('sourceLabel', {
        source: t('onChain'),
        date: () => <DateValue value={readAt} hideEpoch />,
      })}
    </p>
  );
}

function CountedOnce({ count }: { count?: number }) {
  const t = useTranslations('entityProfile.funds');
  if (!count) return null;
  return (
    <p className="type-body-small text-text-secondary">
      {t('countedOnce', { count })}
    </p>
  );
}

/** A project that others share, whole and labelled, because nobody can say whose part is whose. */
function SharedProjects({
  projects,
}: {
  projects: NonNullable<EntityFunds['sharedProjects']>;
}) {
  const t = useTranslations('entityProfile.funds');
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-shared-projects
      className="gap-space-3 flex min-w-0 flex-col"
    >
      <h3 id={id} className="type-title-sm">
        {t('sharedTitle')}
      </h3>
      <p className="type-body-small">{t('sharedNote')}</p>
      <ul className="gap-space-3 flex min-w-0 flex-col">
        {projects.map(({ id: project, title, url, paid, readAt }) => {
          const handoff = url ? recordHandoff(url, 'Sundae') : undefined;
          return (
            <li
              // Two contracts can each have a project with the same ID.
              key={url ?? project}
              className="border-border-subtle gap-space-2 pt-space-3 flex min-w-0 flex-col items-start border-t"
            >
              <Badge kind="neutral" outlined>
                {t('shared')}
              </Badge>
              <p className="type-body-strong wrap-anywhere" translate="no">
                {title ?? project}
              </p>
              <dl className="type-body-small">
                <dt className="text-text-secondary">{t('sharedPaid')}</dt>
                {paid.map(({ ticker, amount }) => (
                  <dd key={ticker}>
                    <AssetAmount asset={ticker} amount={amount} />
                  </dd>
                ))}
              </dl>
              <ReadFromChain readAt={readAt} />
              {handoff && (
                <ExternalLink
                  handoff={handoff}
                  label={t('sharedLinkOf', { project: title ?? project })}
                >
                  {t('sharedLink')}
                </ExternalLink>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Figure({
  metric,
  figure,
  entity,
}: {
  metric: string;
  figure: EntityFundsFigure;
  entity: StubEntity;
}) {
  const t = useTranslations('entityProfile.funds');
  if (figure.kind === 'not published')
    return <FigureStub metric={metric} state="not-published" entity={entity} />;
  if (figure.kind === 'not attributable')
    return (
      <FigureStub
        metric={metric}
        state="not-attributable"
        reason={t(`reasons.${figure.reason}`)}
      />
    );
  const value = { kind: 'ada', lovelace: figure.amount } as const;
  const source = figure.source;
  let chain: FigureBySourceProps['chain'] = {
    id: 'chain',
    readAt: source.kind === 'entity' ? source.recordedOn : source.readAt,
    value,
  };
  let chainLabel: string | undefined;
  if (source.kind === 'reported') chainLabel = reportNames(source.reports);
  if (source.kind === 'entity') {
    chain = { ...chain, from: 'entity' };
    chainLabel = entity.name;
  }
  return (
    <>
      <FigureBySource
        metric={metric}
        groupName={entity.name}
        groupReports={false}
        showSource
        explainZero={figure.kind === 'zero'}
        chain={chain}
        chainLabel={chainLabel}
      />
      <Tokens tokens={figure.tokens} />
      <CountedOnce count={figure.countedOnce} />
      <ExcludesShared count={figure.excludesShared} />
    </>
  );
}

const box =
  'bg-surface-raised border-border-subtle rounded-large p-space-5 gap-space-3 flex min-w-0 flex-col border wrap-anywhere';

/** Paid under USDM agreements: beside the ada totals, never converted to ada or added to them. */
function PaidInUsdm({
  payments,
  name,
}: {
  payments: NonNullable<EntityFunds['paidInUsdm']>;
  name: string;
}) {
  const t = useTranslations('entityProfile.funds');
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-entity-figure="paidInUsdm"
      className={box}
    >
      <h3 id={id} className="type-label text-text-secondary">
        {t('paidInUsdm')}
      </h3>
      {payments.kind === 'amount' ? (
        <>
          <FigureBySource
            metric={t('paidInUsdm')}
            groupName={name}
            groupReports={false}
            showSource
            chain={{
              id: 'agreements',
              readAt: payments.source.readAt,
              value: {
                kind: 'token',
                ticker: payments.currency,
                amount: payments.amount,
              },
            }}
            chainLabel={reportNames(payments.source.reports)}
          />
          <p className="type-body-small">{t('paidInUsdmNote')}</p>
          {payments.excludesShared && (
            <p className="type-body-small text-text-secondary">
              {t('excludesSharedAgreements', {
                count: payments.excludesShared,
              })}
            </p>
          )}
        </>
      ) : (
        <FigureStub
          metric={t('paidInUsdm')}
          state="not-attributable"
          reason={t(`reasons.${payments.reason}`)}
        />
      )}
    </section>
  );
}

/** Awarded, Distributed and Returned, each with where it came from (spec 17 section 10). */
export function EntityFundsFigures({
  funds,
  entity,
}: {
  funds: EntityFunds;
  entity: StubEntity;
}) {
  const t = useTranslations('entityProfile.funds');
  const tracking = useTrackingTranslations();
  const base = useId();
  const { sharedProjects = [], contracts = [], paidInUsdm, onlyUsdm } = funds;
  const metrics: Metric[] = onlyUsdm
    ? []
    : ['awarded', 'distributed', 'returned'];
  let columns = 'tablet:grid-cols-3';
  if (paidInUsdm) columns = onlyUsdm ? '' : 'tablet:grid-cols-2';
  return (
    <>
      <div className={cx('gap-space-4 grid min-w-0', columns)}>
        {metrics.map((metric) => {
          const figure = funds[metric];
          const milestones = figure.kind === 'milestones' ? figure : null;
          const label = t(milestones ? 'milestones' : metric);
          const id = `${base}-${metric}`;
          return (
            <section
              key={metric}
              aria-labelledby={id}
              data-entity-figure={metric}
              className={box}
            >
              <h3 id={id} className="type-label text-text-secondary">
                {label}
              </h3>
              {milestones ? (
                <>
                  <p className="type-title-lg">
                    {t('milestonesValue', {
                      completed: milestones.completed,
                      total: milestones.total,
                    })}
                  </p>
                  <Tokens tokens={milestones.tokens} />
                  <ReadFromChain readAt={milestones.readAt} />
                  <p className="type-body-small">{t('stablecoin')}</p>
                  <CountedOnce count={milestones.countedOnce} />
                  <ExcludesShared count={milestones.excludesShared} />
                </>
              ) : (
                <Figure
                  metric={label}
                  figure={figure as EntityFundsFigure}
                  entity={entity}
                />
              )}
            </section>
          );
        })}
        {paidInUsdm && <PaidInUsdm payments={paidInUsdm} name={entity.name} />}
      </div>
      {sharedProjects.length > 0 && (
        <SharedProjects projects={sharedProjects} />
      )}
      {contracts.length > 0 && (
        <section
          aria-labelledby={`${base}-contracts`}
          data-entity-contracts
          className="gap-space-3 flex min-w-0 flex-col"
        >
          <h3 id={`${base}-contracts`} className="type-title-sm">
            {tracking('contracts.title')}
          </h3>
          <p className="type-body-small text-text-secondary">
            {tracking('contracts.lead')}
          </p>
          <TreasuryContractRows contracts={contracts} heading="h4" dated />
        </section>
      )}
    </>
  );
}
