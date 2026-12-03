'use client';
import { useState, type ReactNode } from 'react';
import { useFormatter, useLocale } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Alert } from '@/components/ui/Alert';
import { AdaAmount, DateValue } from '@/components/formatting/Values';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { FigureStub } from '@/components/budget/FigureStub';
import { budgetProposalHandoff } from '@/lib/proposalDetailHandoff';
import { httpsDestination } from '@/lib/userMarkdown';
import { publicOrigin } from '@/lib/publicMetadata';
import {
  proposalPath,
  proposalTitle,
  publicAmount,
  type ProposalDetailResult,
  type ProposalSlots,
} from '@/lib/proposalDetail';
import { useDetailTranslations } from './useDetailTranslations';

export type PollState = 'loading' | 'none' | 'available' | 'failed';
export type CatalystRecord = {
  proposals: number;
  funded_proposals: number;
  completed_proposals: number;
};
const panel =
  'bg-surface-raised border-border-subtle rounded-large border p-space-5 min-w-0';
const fields = ['problem', 'benefit', 'costs', 'links', 'who'] as const;

export function ProposalPage({
  id,
  result,
  loading = false,
  onRetry,
  canonicalUrl,
  slots = {},
  pollState,
  freshness,
  catalyst,
}: {
  id: string;
  result: ProposalDetailResult;
  loading?: boolean;
  onRetry: () => unknown;
  canonicalUrl?: string;
  slots?: ProposalSlots;
  pollState?: PollState;
  freshness?: { stale?: boolean; failed?: boolean };
  catalyst?: CatalystRecord;
}) {
  const t = useDetailTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  const detail = result.status === 'found' ? result.value : undefined;
  const record = detail?.record;
  const document = detail?.document;
  const attributes = document?.attributes;
  const title = detail
    ? proposalTitle(detail)
    : t(
        loading
          ? 'loading'
          : result.status === 'not-found'
            ? 'notFound'
            : 'failed',
      );
  const query = record
    ? `?${new URLSearchParams({ group: record.group.slug, cycle: record.cycle.slug })}`
    : '';
  const list = `/cardano-governance-proposals${query}`;
  const canonical =
    canonicalUrl ?? `${publicOrigin()}/${locale}${proposalPath(id)}`;
  const proposer = attributes?.creator?.data?.attributes.govtool_username;
  const summary = attributes?.bd_psapb?.data?.attributes;
  const costing = attributes?.bd_costing?.data?.attributes;
  const detailFields = attributes?.bd_proposal_detail?.data?.attributes;
  const requested = record
    ? 'value' in record.requested
      ? record.requested.value
      : undefined
    : publicAmount(costing?.ada_amount);
  const usd = /^(USD|US dollars?|United States dollars?)$/i.test(
    costing?.preferred_currency?.data?.attributes.currency_name ?? '',
  )
    ? publicAmount(costing?.amount_in_preferred_currency)
    : undefined;
  const contract =
    detailFields?.contract_type_name?.data?.attributes.contract_type_name;
  const closed = record?.cycle.state === 'closed';
  const sourceId =
    document?.id === undefined
      ? /^[1-9]\d{0,14}$/.test(id) && document
        ? id
        : undefined
      : String(document.id);
  const discussion =
    sourceId && /^[1-9]\d{0,14}$/.test(sourceId)
      ? budgetProposalHandoff(sourceId)
      : undefined;
  const sourceLinks =
    attributes?.bd_further_information?.data?.attributes.proposal_links ?? [];
  const text = (value: string | null | undefined) =>
    value ? (
      <div translate="no">
        <h3 className="sr-only">{t('proposerText')}</h3>
        <UserMarkdown source={value} />
      </div>
    ) : (
      <p className="text-text-secondary type-body-small">{t('textMissing')}</p>
    );
  const heading = (name: (typeof fields)[number], children: ReactNode) => (
    <section
      id={name}

      className="space-y-space-4 scroll-mt-24"
    >
      <h2 id={`${name}-title`} className="type-title-md">
        {t(name)}
      </h2>
      {children}
    </section>
  );
  const missingFact = (metric: string) => (
    <FigureStub
      metric={metric}
      state={
        record?.requested.availability === 'not imported'
          ? 'not-imported'
          : 'not-published'
      }
    />
  );
  return (
    <article
      className="base_container text-text-primary py-space-6 space-y-space-6 min-w-0 wrap-anywhere"
      data-proposal-state={loading ? 'loading' : result.status}
    >
      <nav aria-label={t('breadcrumb')} className="tablet:block hidden">
        <ol className="type-body-small gap-space-2 flex min-w-0 flex-wrap">
          {[
            { label: t('home'), href: '/' },
            { label: t('proposals') },
            { label: t('offchain'), href: '/cardano-governance-proposals' },
            ...(record ? [{ label: record.group.name, href: list }] : []),
            { label: title },
          ].map((crumb, index) => (
            <li
              key={`${index}-${crumb.label}`}
              className="gap-space-2 flex min-w-0"
            >
              <span aria-hidden="true">{index ? '/' : ''}</span>
              {crumb.href ? (
                <Link href={crumb.href}>{crumb.label}</Link>
              ) : (
                <span
                  aria-current={index === (record ? 4 : 3) ? 'page' : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <Link href={list}>{t('back')}</Link>
      {loading ? (
        <>
          <h1 className="type-title-xl">{t('loading')}</h1>
          <div
            aria-busy="true"

            className="gap-space-5 grid"
          >
            {[
              'title',
              'facts',
              'response',
              'decision',
              'body',
              'mandate',
              'catalyst',
              'sources',
            ].map((name) => (
              <div
                key={name}
                data-skeleton={name}
                className="bg-surface-sunken rounded-large h-24"
              />
            ))}
          </div>
        </>
      ) : !detail ? (
        <div className={panel}>
          <h1 className="type-title-lg">{title}</h1>
          <p className="type-body my-space-4">
            {t(result.status === 'not-found' ? 'notFoundBody' : 'failedBody')}
          </p>
          {result.status !== 'not-found' && (
            <Button variant="secondary" onClick={onRetry}>
              {t('retry')}
            </Button>
          )}
        </div>
      ) : (
        <>
          <header className="space-y-space-4">
            <div className="gap-space-2 flex flex-wrap">
              {record ? (
                <>
                  <Badge kind="neutral">{record.group.name}</Badge>
                  <Badge kind="neutral" outlined>
                    {record.cycle.label}
                  </Badge>
                  <Badge
                    kind={record.cycle.state === 'open' ? 'success' : 'neutral'}
                  >
                    {t(
                      (
                        {
                          open: 'stateOpen',
                          closed: 'stateClosed',
                          'not-started': 'stateNotStarted',
                          ongoing: 'stateOngoing',
                        } as const
                      )[record.cycle.state],
                    )}
                  </Badge>
                </>
              ) : (
                <Badge kind="neutral" outlined>
                  {t('membershipMissing')}
                </Badge>
              )}
              {summary?.type_name?.data?.attributes.type_name && (
                <Badge kind="neutral" outlined>
                  {summary.type_name.data.attributes.type_name}
                </Badge>
              )}
            </div>
            <h1 className="type-title-xl max-w-[1100px]" translate="no">
              {title}
            </h1>
            <dl className="type-body-small gap-x-space-5 gap-y-space-2 text-text-secondary flex flex-wrap">
              <div>
                <dt className="inline">{t('proposer')}: </dt>
                <dd className="inline" translate="no">
                  {proposer || t('notPublished')}
                </dd>
              </div>
              <div>
                <dt className="inline">{t('committee')}: </dt>
                <dd className="inline" translate="no">
                  {summary?.committee_name?.data?.attributes.committee_name ||
                    t('notPublished')}
                </dd>
              </div>
              <div>
                <dt className="inline">{t('edited')}: </dt>
                <dd className="inline">
                  {attributes?.updatedAt &&
                  Number.isFinite(Date.parse(attributes.updatedAt)) ? (
                    <DateValue value={attributes.updatedAt} hideEpoch />
                  ) : (
                    t('notImported')
                  )}
                </dd>
              </div>
            </dl>
            <div className="gap-space-4 flex flex-wrap items-center">
              {discussion && (
                <ExternalLink handoff={discussion} label={t('govtool')} />
              )}
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(canonical);
                    setCopyState('copied');
                  } catch {
                    setCopyState('failed');
                  }
                }}
              >
                {t('copy')}
              </Button>
              <span role="status" className="type-body-small">
                {copyState === 'copied'
                  ? t('copied')
                  : copyState === 'failed'
                    ? t('copyFailed')
                    : ''}
              </span>
              {copyState === 'failed' && (
                <code className="type-body-small select-all">{canonical}</code>
              )}
            </div>
          </header>
          {detail.sourceFailed && (
            <Alert kind="warning" title={t('proposal')}>
              {t('sourceFailed')}
            </Alert>
          )}
          {detail.sourceFailed && (
            <Button variant="secondary" onClick={onRetry}>
              {t('retry')}
            </Button>
          )}
          {record?.cycle.state === 'open' && freshness?.stale && (
            <Alert kind="warning" title={t('stale')}>
              {t('staleBody')}
            </Alert>
          )}
          {record?.cycle.state === 'open' && freshness?.failed && (
            <Alert kind="warning" title={t('stale')}>
              {t('freshnessFailed')}
            </Alert>
          )}
          {closed && (
            <p className="type-body-small text-text-secondary">{t('closed')}</p>
          )}
          <dl className="gap-space-4 tablet:grid-cols-3 grid min-w-0">
            <div className={panel}>
              <dt className="type-label text-text-secondary mb-space-3">
                {t('requested')}
              </dt>
              <dd className="type-title-md">
                {requested === undefined ? (
                  missingFact(t('requested'))
                ) : (
                  <AdaAmount value={requested} context="signing" />
                )}
              </dd>
            </div>
            <div className={panel}>
              <dt className="type-label text-text-secondary mb-space-3">
                {t('usd')}
              </dt>
              <dd className="type-title-md">
                {usd === undefined ? (
                  <FigureStub metric={t('usd')} state="not-published" />
                ) : (
                  format.number(usd, { style: 'currency', currency: 'USD' })
                )}
              </dd>
              {usd !== undefined &&
                publicAmount(costing?.usd_to_ada_conversion_rate) !==
                  undefined && (
                  <p className="type-body-small mt-space-2">
                    {t('rate', {
                      rate: format.number(
                        publicAmount(costing!.usd_to_ada_conversion_rate)!,
                      ),
                    })}
                  </p>
                )}
            </div>
            <div className={panel}>
              <dt className="type-label text-text-secondary mb-space-3">
                {t('contract')}
              </dt>
              <dd className="type-body" translate="no">
                {contract || (
                  <FigureStub metric={t('contract')} state="not-published" />
                )}
              </dd>
            </div>
          </dl>
          <div data-slot="onchain" className="empty:hidden">
            {record?.action ? slots.onchain : null}
          </div>
          <div className="gap-space-6 grid min-w-0 items-start min-[1024px]:grid-cols-[minmax(0,1fr)_300px] min-[1024px]:grid-rows-[auto_1fr] min-[1536px]:grid-cols-[160px_minmax(0,1fr)_416px]">
            <nav
              aria-label={t('toc')}
              className="sticky top-24 hidden min-[1536px]:col-start-1 min-[1536px]:row-span-2 min-[1536px]:block"
            >
              <ul className="space-y-space-3">
                {fields.map((name) => (
                  <li key={name}>
                    <a
                      className="type-body-small text-action-primary underline focus-visible:outline-2"
                      href={`#${name}`}
                    >
                      {t(name)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div
              data-slot="decision-stack"
              className="space-y-space-4 min-w-0 min-[1024px]:col-start-2 min-[1024px]:row-start-1 min-[1536px]:col-start-3"
            >
              <div data-slot="response">{closed ? null : slots.response}</div>
              <section
                data-slot="decision"
                aria-label={t('decision')}
                className={
                  record?.group.mechanism.kind === 'drep-poll' || slots.decision
                    ? panel
                    : 'empty:hidden'
                }
              >
                {slots.decision ??
                  (record?.group.mechanism.kind === 'drep-poll' && (
                    <>
                      <h2 className="type-title-sm mb-space-3">
                        {t('decision')}
                      </h2>
                      <p className="type-body-small">
                        {t(
                          pollState === 'none'
                            ? 'noPoll'
                            : pollState === 'available'
                              ? 'pollAvailable'
                              : pollState === 'loading'
                                ? 'loading'
                                : 'pollUnavailable',
                        )}
                      </p>
                    </>
                  ))}
              </section>
            </div>
            <div
              data-slot="proposal-body"
              className="space-y-space-7 type-body max-w-[720px] min-w-0 min-[1024px]:col-start-1 min-[1024px]:row-span-2 min-[1024px]:row-start-1 min-[1536px]:col-start-2"
            >
              {heading('problem', text(summary?.problem_statement))}
              {heading('benefit', text(summary?.proposal_benefit))}
              {heading(
                'costs',
                <div
                  role="region"
                  tabIndex={0}
                  aria-labelledby="costs-title"
                  className="border-border-subtle rounded-large min-w-0 overflow-auto border focus-visible:outline-2"
                >
                  <table className="w-full min-w-[400px] border-collapse text-start">
                    <thead className="bg-surface-sunken">
                      <tr>
                        <th
                          scope="col"
                          className="type-label p-space-3 text-start"
                        >
                          {t('costDescription')}
                        </th>
                        <th
                          scope="col"
                          className="type-label p-space-3 text-end"
                        >
                          {t('costAmount')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="p-space-3">
                          {text(costing?.cost_breakdown)}
                        </td>
                        <td className="p-space-3 text-end">
                          {requested === undefined ? (
                            t('notPublished')
                          ) : (
                            <AdaAmount value={requested} context="signing" />
                          )}
                        </td>
                      </tr>
                    </tbody>
                    <tfoot className="border-border-subtle border-t">
                      <tr>
                        <th
                          scope="row"
                          className="type-label p-space-3 text-start"
                        >
                          {t('total')}
                        </th>
                        <td className="p-space-3 text-end">
                          {requested === undefined ? (
                            t('notPublished')
                          ) : (
                            <AdaAmount value={requested} context="signing" />
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>,
              )}
              {heading(
                'links',
                sourceLinks.length ? (
                  <ul className="space-y-space-3">
                    {sourceLinks.map((source, i) => (
                      <li key={`${source.prop_link}-${i}`}>
                        {source.prop_link &&
                        httpsDestination(source.prop_link) ? (
                          <Link external href={source.prop_link}>
                            {source.prop_link_text || source.prop_link}
                          </Link>
                        ) : (
                          <span translate="no">
                            {[source.prop_link_text, source.prop_link]
                              .filter(Boolean)
                              .join(' — ')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="type-body-small text-text-secondary">
                    {t('notPublished')}
                  </p>
                ),
              )}
              {heading(
                'who',
                <>
                  {proposer && <p translate="no">{proposer}</p>}
                  {text(
                    attributes?.bd_proposal_ownership?.data?.attributes
                      .social_handles,
                  )}
                  {detailFields?.experience && text(detailFields.experience)}
                </>,
              )}
            </div>
            <div
              data-slot="source-stack"
              className="space-y-space-4 min-w-0 min-[1024px]:col-start-2 min-[1024px]:row-start-2 min-[1536px]:col-start-3"
            >
              <div data-slot="mandate" className="empty:hidden">
                {record?.mandateAction ? slots.mandate : null}
              </div>
              <section className={panel} aria-labelledby="catalyst-title">
                <h2 id="catalyst-title" className="type-title-sm mb-space-3">
                  {t('catalyst')}
                </h2>
                {catalyst ? (
                  <dl className="type-body-small space-y-space-2">
                    <div>
                      <dt className="inline">{t('funded')}: </dt>
                      <dd className="inline">
                        {format.number(catalyst.funded_proposals)} /{' '}
                        {format.number(catalyst.proposals)}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline">{t('completed')}: </dt>
                      <dd className="inline">
                        {format.number(catalyst.completed_proposals)}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="type-body-small text-text-secondary">
                    {t('catalystMissing')}
                  </p>
                )}
                {proposer && (
                  <div className="mt-space-3">
                    <Link
                      external
                      href={`https://www.lidonation.com/en/catalyst-explorer?search=${encodeURIComponent(proposer)}`}
                    >
                      {t('catalystLink')}
                    </Link>
                  </div>
                )}
              </section>
              <section className={panel} aria-labelledby="sources-title">
                <h2 id="sources-title" className="type-title-sm mb-space-3">
                  {t('sources')}
                </h2>
                {record?.sources.length ? (
                  <ul className="space-y-space-4">
                    {record.sources.map((source, i) => (
                      <li
                        key={`${source.url}-${i}`}
                        className="type-body-small"
                      >
                        {httpsDestination(source.url) ? (
                          <Link external href={source.url}>
                            {source.name}
                          </Link>
                        ) : (
                          <span>
                            {source.name}: {source.url}
                          </span>
                        )}
                        <p className="text-text-secondary mt-space-1">
                          {t('readAt')}:{' '}
                          <DateValue value={source.readAt} hideEpoch />
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="type-body-small text-text-secondary">
                    {t('sourcesMissing')}
                  </p>
                )}
              </section>
            </div>
          </div>
          <div data-slot="comments" className="empty:hidden">
            {slots.comments}
          </div>
        </>
      )}
    </article>
  );
}
