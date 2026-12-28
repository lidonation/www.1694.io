'use client';

import { SplitReadingRail } from '@/components/layout/SplitReadingRail';
import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { AttributedEntityLine } from '@/components/entities/AttributedEntityLine';
import { useState, type ReactNode } from 'react';
import { useFormatter, useLocale } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Alert } from '@/components/ui/Alert';
import { AdaAmount, DateValue } from '@/components/formatting/Values';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { UpstreamPollSummary } from '@/components/budget/UpstreamPollSummary';
import { EkklesiaResultsCard } from '@/components/budget/EkklesiaResultsCard';
import { GrantDetails, GrantStatus } from '@/components/budget/GrantDetails';
import { AgreementDetails } from '@/components/budget/ContributorAgreement';
import { MemberRequestDetails } from '@/components/budget/MemberRequest';
import { TrackRecordCard } from '@/components/budget/TrackRecordCard';
import { EkklesiaWhoVotedCard } from '@/components/governance/WhoVotedCard';
import { ActionId } from '@/components/governance/ActionId';
import { MandateActionCard } from '@/components/budget/MandateActionCard';
import { FigureStub } from '@/components/budget/FigureStub';
import {
  budgetProposalHandoff,
  catalystExplorerSearch,
} from '@/lib/proposalDetailHandoff';
import { httpsDestination } from '@/lib/userMarkdown';
import { publicOrigin } from '@/lib/publicMetadata';
import { proposalListHref, proposalTrail } from '@/lib/pageTrails';
import {
  proposalPath,
  proposalSourceId,
  proposalTitle,
  publicAmount,
  type CatalystRecord,
  type ProposalDetailResult,
  type ProposalSlots,
} from '@/lib/proposalDetail';
import { supportsPoll } from '@/lib/proposalScope';
import { DecisionCard, type PollResult } from './DecisionCard';
import {
  ProposalOnchain,
  ProposalFact,
  ProposalActionLink,
  ProposalOnchainSources,
} from '@/components/budget/ProposalOnchain';
import { useOnchainTranslations } from '@/components/budget/useOnchainTranslations';
import {
  isOnchainProposal,
  proposalOnchainSections,
  type onchainSections,
} from '@/lib/proposalOnchain';
import { useDetailTranslations } from './useDetailTranslations';
import { raisedPanel as panel } from '@/components/ui/classes';

export type PollState = 'loading' | 'none' | 'available' | 'failed';
const fields = ['problem', 'benefit', 'costs', 'links', 'who'] as const;

const detailGrid =
  'gap-space-6 grid min-w-0 items-start min-[1024px]:grid-cols-[minmax(0,1fr)_300px] min-[1536px]:grid-cols-[160px_minmax(0,1fr)_416px]';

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
  const ot = useOnchainTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  const detail = result.status === 'found' ? result.value : undefined;
  const record = detail?.record;
  const onchain = isOnchainProposal(record);
  const request = record?.memberRequest ?? null;
  const agreement = record?.agreement ?? null;
  // An unpaid member request never reaches the chain, but its record is complete.
  const recorded = onchain || Boolean(request);
  let vendorLine = ot('notPublished');
  if (record?.onchain?.vendor?.value)
    vendorLine = ot('vendor', { name: record.onchain.vendor.value });
  else if (record?.onchain?.administrator)
    vendorLine = ot('administrator', { name: record.onchain.administrator });
  const statusStep =
    record?.onchain?.steps?.find((step) => step.state === 'at this step') ??
    record?.onchain?.steps?.filter((step) => step.state === 'reached').at(-1);
  const document = detail?.document;
  const attributes = document?.attributes;
  let title = t('failed');
  if (loading) title = t('loading');
  else if (detail) title = proposalTitle(detail);
  else if (result.status === 'not-found') title = t('notFound');
  const list = proposalListHref(record);
  const canonical =
    canonicalUrl ?? `${publicOrigin()}/${locale}${proposalPath(id)}`;
  const proposer = attributes?.creator?.data?.attributes.govtool_username;
  const summary = attributes?.bd_psapb?.data?.attributes;
  const costing = attributes?.bd_costing?.data?.attributes;
  const detailFields = attributes?.bd_proposal_detail?.data?.attributes;
  let requested = publicAmount(costing?.ada_amount);
  if (record)
    requested =
      'value' in record.requested ? record.requested.value : undefined;
  const usd = /^(USD|US dollars?|United States dollars?)$/i.test(
    costing?.preferred_currency?.data?.attributes.currency_name ?? '',
  )
    ? publicAmount(costing?.amount_in_preferred_currency)
    : undefined;
  const contract =
    detailFields?.contract_type_name?.data?.attributes.contract_type_name;
  const rate =
    usd === undefined
      ? undefined
      : publicAmount(costing?.usd_to_ada_conversion_rate);
  const requestedAmount =
    requested === undefined ? (
      t('notPublished')
    ) : (
      <AdaAmount value={requested} context="signing" />
    );
  let fallbackPoll: PollResult = { status: 'loading' };
  if (pollState === 'none') fallbackPoll = { status: 'none' };
  else if (pollState === 'failed')
    fallbackPoll = { status: 'failed', retry: onRetry };
  const grant = record?.kind === 'grant' ? record.grant : null;
  const hasPollMechanism = !grant && supportsPoll(record?.group);
  let contents: readonly string[] = fields;
  if (onchain && record) contents = proposalOnchainSections(record);
  // Grants and unpaid member requests are one section, so they need no contents list.
  else if (grant || request) contents = [];
  const closed = record?.cycle.state === 'closed';
  const responseSlot = closed ? slots.ownResponse : slots.response;
  const sourceId = proposalSourceId(detail, id);
  const discussion = sourceId ? budgetProposalHandoff(sourceId) : undefined;
  let copyMessage = '';
  if (copyState === 'copied') copyMessage = t('copied');
  else if (copyState === 'failed') copyMessage = t('copyFailed');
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
    <section id={name} className="space-y-space-4 scroll-mt-24">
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
  const crumbs = proposalTrail(t, title, record);
  return (
    <article
      className="base_container text-text-primary py-space-6 space-y-space-6 min-w-0 wrap-anywhere"
      data-proposal-state={loading ? 'loading' : result.status}
    >
      <nav aria-label={t('breadcrumb')} className="tablet:block hidden">
        <ol className="type-body-small gap-space-2 flex min-w-0 flex-wrap">
          {crumbs.map((crumb, index) => (
            <li
              key={`${index}-${crumb.label}`}
              className="gap-space-2 flex min-w-0"
            >
              <span aria-hidden="true">{index ? '/' : ''}</span>
              {crumb.href ? (
                <Link href={crumb.href}>{crumb.label}</Link>
              ) : (
                <span
                  aria-current={
                    index === crumbs.length - 1 ? 'page' : undefined
                  }
                >
                  {crumb.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <Link href={list}>{t('back')}</Link>
      {loading && (
        <>
          <h1 className="sr-only">{t('loading')}</h1>
          <p role="status" className="sr-only">
            {t('loading')}
          </p>
          <div aria-hidden="true" aria-busy="true" className="gap-space-5 grid">
            <div className="flex gap-2">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-6 w-20" />
            </div>
            <Skeleton className="h-12 w-4/5" />
            <Skeleton className="h-5 w-2/3" />
            <div className="gap-space-4 tablet:grid-cols-3 grid">
              <PlaceholderPanel />
              <PlaceholderPanel />
              <PlaceholderPanel />
            </div>
            <div className={detailGrid}>
              <div className="hidden min-[1536px]:block">
                <PlaceholderPanel />
              </div>
              <div className="grid gap-4 min-[1024px]:col-start-2 min-[1024px]:row-start-1 min-[1536px]:col-start-3">
                <PlaceholderPanel className="min-h-52" />
                <PlaceholderPanel className="min-h-32" />
              </div>
              <div className="grid gap-6 min-[1024px]:col-start-1 min-[1024px]:row-start-1 min-[1536px]:col-start-2">
                <PlaceholderPanel className="min-h-48" />
                <PlaceholderPanel className="min-h-52" />
              </div>
            </div>
          </div>
        </>
      )}
      {!loading && !detail && (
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
      )}
      {!loading && detail && (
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
                    {recorded && statusStep
                      ? statusStep.label
                      : t(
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
            <h1
              className="type-title-xl max-w-[1100px] [&_.ada-title-glyph]:font-sans"
              translate="no"
            >
              {onchain
                ? title.split('₳').map((part, i) => (
                    <span key={i}>
                      {i > 0 && <span className="ada-title-glyph">₳</span>}
                      {part}
                    </span>
                  ))
                : title}
            </h1>
            {record?.entity && (
              <AttributedEntityLine
                label="submitted-by"
                attribution={record.entity}
              />
            )}
            {recorded ? (
              <div className="type-body-small text-text-secondary space-y-space-2">
                <p>{vendorLine}</p>
                {record?.onchain?.distribution?.contracts.map((contract) => (
                  <div
                    key={contract.id}
                    className="gap-space-2 flex min-w-0 flex-wrap items-center"
                  >
                    <span>{ot('contract')}:</span>
                    <ActionId
                      id={contract.id}
                      displayId={contract.id}
                      copyLabel={ot('copy', { label: ot('contract') })}
                    />
                  </div>
                ))}
              </div>
            ) : (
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
            )}
            <div className="gap-space-4 flex flex-wrap items-center">
              {onchain && record && <ProposalActionLink record={record} />}
              {!onchain && discussion && (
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
                {copyMessage}
              </span>
              {copyState === 'failed' && (
                <code className="type-body-small select-all">{canonical}</code>
              )}
            </div>
          </header>
          {detail.archive && (
            <p className="type-body-small text-text-secondary">
              {t('archiveNotice')}
            </p>
          )}
          {record?.upstreamText && (
            <section
              aria-label={t('upstreamSource')}
              className="gap-space-4 flex flex-col"
            >
              <h2 className="type-title-md">{t('upstreamSource')}</h2>
              {record.upstreamText.withdrawn && <p>{t('upstreamWithdrawn')}</p>}
              {record.ekklesiaId ? (
                <>
                  <EkklesiaResultsCard proposalId={record.ekklesiaId} />
                  {/* Keyed so another proposal starts again on page 1. */}
                  <EkklesiaWhoVotedCard
                    key={record.ekklesiaId}
                    proposalId={record.ekklesiaId}
                  />
                </>
              ) : (
                record.upstreamPoll && (
                  <UpstreamPollSummary poll={record.upstreamPoll} />
                )
              )}
              {record.upstreamText.summary && (
                <div>
                  <h3 className="type-title-sm">{t('upstreamSummary')}</h3>
                  {text(record.upstreamText.summary)}
                </div>
              )}
              {record.upstreamText.rationale && (
                <div>
                  <h3 className="type-title-sm">{t('upstreamRationale')}</h3>
                  {text(record.upstreamText.rationale)}
                </div>
              )}
              <Link external href={record.upstreamText.viewUrl}>
                {t('viewAtIntersect')}
              </Link>
            </section>
          )}
          {detail.sourceFailed && (
            <>
              <Alert kind="warning" title={t('proposal')}>
                {t('sourceFailed')}
              </Alert>
              <Button variant="secondary" onClick={onRetry}>
                {t('retry')}
              </Button>
            </>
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
          {agreement ? null : record && (recorded || grant) ? (
            <dl className="gap-space-4 tablet:grid-cols-3 grid min-w-0">
              {(['requested', 'awarded', 'paid'] as const).map((metric) => (
                <div key={metric} className={panel}>
                  <dt className="type-label text-text-secondary mb-space-3">
                    {ot(metric)}
                  </dt>
                  <dd className="type-title-md">
                    <ProposalFact
                      label={ot(metric)}
                      figure={
                        metric === 'requested'
                          ? record.requested
                          : record.onchain?.[metric]
                      }
                    />
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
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
                {rate !== undefined && (
                  <p className="type-body-small mt-space-2">
                    {t('rate', { rate: format.number(rate) })}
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
          )}
          <div className={detailGrid}>
            {contents.length > 0 && (
              <nav
                aria-label={t('toc')}
                className="min-[1536px]:sticky-rail hidden min-[1536px]:col-start-1 min-[1536px]:row-start-1 min-[1536px]:block"
              >
                <ul className="space-y-space-3">
                  {contents.map((name) => (
                    <li key={name}>
                      <a
                        className="type-body-small text-action-primary underline focus-visible:outline-2"
                        href={`#${name}`}
                      >
                        {onchain
                          ? ot(name as (typeof onchainSections)[number])
                          : t(name as (typeof fields)[number])}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            <SplitReadingRail className="gap-space-6 min-[1024px]:sticky-rail contents min-w-0 min-[1024px]:col-start-2 min-[1024px]:row-start-1 min-[1024px]:flex min-[1024px]:flex-col min-[1536px]:col-start-3">
              <div
                data-slot="decision-stack"
                className="space-y-space-4 min-w-0"
              >
                <div data-slot="response">
                  {hasPollMechanism ? responseSlot : null}
                </div>
                <div id="decision" data-slot="decision" className={panel}>
                  {grant ? (
                    <GrantStatus grant={grant} />
                  ) : detail.archive ? (
                    <>
                      <h2 className="type-title-md">{t('archivePoll')}</h2>
                      {detail.archive.counts ? (
                        <p>{t('archiveCounts', detail.archive.counts)}</p>
                      ) : (
                        <p>{t('archiveNoPoll')}</p>
                      )}
                    </>
                  ) : (
                    (slots.decision ?? (
                      <DecisionCard
                        group={record?.group ?? { name: '' }}
                        figures={record?.roundReportedFigures}
                        poll={fallbackPoll}
                      />
                    ))
                  )}
                </div>
              </div>
              <div
                data-slot="proposal-body"
                className="space-y-space-7 type-body max-w-[720px] min-w-0 min-[1024px]:col-start-1 min-[1024px]:row-start-1 min-[1536px]:col-start-2"
              >
                {grant ? (
                  <GrantDetails grant={grant} />
                ) : onchain && record ? (
                  <div data-slot="onchain" className="space-y-space-6">
                    {request && <MemberRequestDetails request={request} />}
                    {agreement && <AgreementDetails agreement={agreement} />}
                    {slots.onchain ?? <ProposalOnchain record={record} />}
                  </div>
                ) : request ? (
                  <MemberRequestDetails request={request} />
                ) : (
                  <>
                    {heading('problem', text(summary?.problem_statement))}
                    {heading('benefit', text(summary?.proposal_benefit))}
                    {heading(
                      'costs',
                      <div
                        data-table-scroll
                        role="region"
                        tabIndex={0}
                        aria-labelledby="costs-title"
                        className="border-border-subtle rounded-large min-w-0 border"
                      >
                        <table className="w-full min-w-[400px] text-start">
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
                                {requestedAmount}
                              </td>
                            </tr>
                          </tbody>
                          <tfoot>
                            <tr>
                              <th
                                scope="row"
                                className="border-border-subtle type-label p-space-3 border-t text-start"
                              >
                                {t('total')}
                              </th>
                              <td className="border-border-subtle p-space-3 border-t text-end">
                                {requestedAmount}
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
                        {detailFields?.experience &&
                          text(detailFields.experience)}
                      </>,
                    )}
                  </>
                )}
              </div>
              <div data-slot="source-stack" className="space-y-space-4 min-w-0">
                {record?.trackRecord && (
                  <TrackRecordCard trackRecord={record.trackRecord} />
                )}
                {record?.mandateAction && (
                  <div data-slot="mandate">
                    {slots.mandate ?? (
                      <MandateActionCard mandate={record.mandateAction} />
                    )}
                  </div>
                )}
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
                      <Link external href={catalystExplorerSearch(proposer)}>
                        {t('catalystLink')}
                      </Link>
                    </div>
                  )}
                </section>
                <section className={panel} aria-labelledby="sources-title">
                  <h2 id="sources-title" className="type-title-sm mb-space-3">
                    {t('sources')}
                  </h2>
                  {onchain && record && (
                    <ProposalOnchainSources record={record} />
                  )}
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
            </SplitReadingRail>
          </div>
          <div data-slot="comments" className="empty:hidden">
            {slots.comments}
          </div>
        </>
      )}
    </article>
  );
}
