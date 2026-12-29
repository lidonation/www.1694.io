'use client';
import { useEffect, useRef, useState } from 'react';
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { useGetVoterGovActionsQuery } from '@/hooks/useGetVoterGovActions';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { PATHS } from '@/constants/paths';
import { DateValue, TimeOfDay } from '@/components/formatting/Values';
import { SelectButton } from '@/components/ui/SelectButton';
import { Pagination } from '@/components/ui/Pagination';
import { StatePanel } from '@/components/ui/StatePanel';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { Alert } from '@/components/ui/Alert';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { BreadcrumbNotice } from '@/components/ui/BreadcrumbRow';
import { focusRing } from '@/components/ui/classes';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { drepLinkPath } from '@/lib/profileTabs';
import { sourceLanguage } from '@/lib/sourceLanguage';
import { timelineVoteReference } from '@/lib/governanceReference';
import { votesFreshness } from '@/lib/votesFreshness';
import {
  impactDreps,
  impactDrepKey,
  impactHref,
  impactPageNumber,
} from '@/lib/voterImpact';
import { normalizeStakeAddress } from './voterPresentation';
import { ImpactVoteCard } from './ImpactVoteCard';
import {
  ImpactTypeCard,
  ImpactTreasuryCard,
  impactCard,
} from './ImpactAggregates';
import type { VoterGovActions } from '../../../types/api';
import './impact.css';

export function ImpactTab() {
  const { voterId } = useParams<{ voterId: string }>();
  const address = normalizeStakeAddress(voterId) ?? '';
  const { accountInfo, isAuthenticated } = useAuth();
  const params = new URLSearchParams(useSearchParams().toString());
  const drep = params.get('drep') ?? '';
  const page = impactPageNumber(params);
  // The unfiltered response keeps the complete By DRep summary under a filter.
  const record = useGetVoterGovActionsQuery(
    address,
    drep ? 1 : page,
    undefined,
    5,
  );
  const known = impactDreps(record.voterGovActions).some(
    (item) => impactDrepKey(item.id) === impactDrepKey(drep),
  );
  const filtered = useGetVoterGovActionsQuery(
    address,
    page,
    drep,
    5,
    Boolean(drep && known),
  );
  const query = drep && known ? filtered : record;
  return (
    <ImpactComposition
      data={query.voterGovActions}
      record={record.voterGovActions}
      busy={
        query.isVoterGovActionsFetching ||
        (!record.voterGovActions && record.isVoterGovActionsFetching)
      }
      error={Boolean(query.voterGovActionsError || record.voterGovActionsError)}
      retry={() => {
        void record.retryVoterGovActions({ cancelRefetch: false });
        if (drep && known)
          void filtered.retryVoterGovActions({ cancelRefetch: false });
      }}
      ownPage={Boolean(
        isAuthenticated && address && accountInfo?.stakeKeyBech32 === address,
      )}
    />
  );
}

export type ImpactCompositionProps = {
  data?: VoterGovActions;
  record?: VoterGovActions;
  busy: boolean;
  error: boolean;
  retry: () => void;
  ownPage: boolean;
};
export function ImpactComposition({
  data,
  record,
  busy,
  error,
  retry,
  ownPage,
}: ImpactCompositionProps) {
  const t = useTranslations('impact');
  const voter = useTranslations('voter');
  const tab = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const recoveryFocus = useRef(false);
  const retrying = useRef(false);
  const navigationFocus = useRef(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (busy) return;
    retrying.current = false;
    if (recoveryFocus.current) {
      recoveryFocus.current = false;
      if (document.activeElement === document.body) heading.current?.focus();
    }
  }, [busy, data, error]);
  const checkAgain = () => {
    if (busy || retrying.current) return;
    retrying.current = true;
    recoveryFocus.current =
      tab.current?.contains(document.activeElement) ?? false;
    retry();
  };
  const path = usePathname();
  const router = useRouter();
  const params = new URLSearchParams(useSearchParams().toString());
  const drep = params.get('drep') ?? '',
    page = impactPageNumber(params);
  const complete = record ?? data;
  const dreps = impactDreps(complete);
  const selected = dreps.find(
    (item) => impactDrepKey(item.id) === impactDrepKey(drep),
  );
  const unknownDrep = Boolean(drep && complete && !selected);
  const automatic =
    complete?.current_delegation.kind === 'always_abstain' ||
    complete?.current_delegation.kind === 'always_no_confidence';
  const optionName = voter(
    complete?.current_delegation.kind === 'always_no_confidence'
      ? 'noConfidence'
      : 'abstain',
  );
  const loading = !data && !error;
  const rows = (data?.data ?? []).filter(
    (row) => !drep || row.row_kind !== 'counted',
  );
  const empty = Boolean(data && rows.length === 0);
  const pastEnd = Boolean(empty && page > Math.max(1, data?.totalPages ?? 0));
  const never = data?.history.state === 'never_delegated';
  const historyUnknown =
    data?.history.state === 'unknown' && data.periods.length === 0;
  const showSummary =
    loading ||
    (!never && !historyUnknown && !(error && !data) && dreps.length > 0);
  const showTotals =
    loading ||
    Boolean(
      data &&
      !automatic &&
      !never &&
      !historyUnknown &&
      !unknownDrep &&
      (!empty || pastEnd || drep),
    );
  const freshness = votesFreshness(data, now);
  const missing = rows.some(
    (row) => !timelineVoteReference(row, data?.chainEpoch).title,
  );
  const location = params.toString();
  useEffect(() => {
    if (!navigationFocus.current || busy) return;
    navigationFocus.current = false;
    heading.current?.focus();
  }, [location, busy]);
  const go = (change: { page?: number; drep?: string }) => {
    navigationFocus.current = true;
    router.push(impactHref(path, params, change), { scroll: false });
  };
  let count = '';
  if (data) {
    const names = [];
    if (data.summary.dreps > 0)
      names.push(t('drepCount', { count: data.summary.dreps }));
    if (!drep)
      for (const option of data.summary.byAutomatic)
        names.push(
          voter(option.kind === 'always_abstain' ? 'abstain' : 'noConfidence'),
        );
    if (automatic && !drep && data.summary.byAutomatic.length === 0)
      names.push(optionName);
    const main =
      data.totalItems > data.summary.actions
        ? t('voteActionCount', {
            votes: data.totalItems,
            actions: data.summary.actions,
          })
        : t('actionCount', { count: data.summary.actions });
    count = [main, ...names].join(' · ');
  }
  let body;
  if (unknownDrep)
    body = (
      <StatePanel
        title={t('unknownDrep')}
        actions={[{ children: t('showAll'), onClick: () => go({ drep: '' }) }]}
      >
        {t('unknownDrepBody')}
      </StatePanel>
    );
  else if (loading)
    body = (
      <div
        aria-busy="true"
        aria-label={t('loading')}
        className="gap-space-5 flex flex-col"
      >
        {[1, 2, 3].map((key) => (
          <div key={key} data-impact-vote-placeholder="" className={impactCard}>
            <Skeleton className="h-48 w-full" />
          </div>
        ))}
      </div>
    );
  else if (!data)
    body = (
      <StatePanel
        title={t('failed')}
        actions={[
          { children: t('tryAgain'), onClick: checkAgain, pending: busy },
        ]}
      >
        {t('failedBody')}
      </StatePanel>
    );
  else if (pastEnd)
    body = (
      <StatePanel
        title={t('pastEnd')}
        actions={[{ children: t('firstPage'), onClick: () => go({ page: 1 }) }]}
      >
        {t('pastEndBody')}
      </StatePanel>
    );
  else if (empty) {
    let title = t('noVotes'),
      description = t('noVotesBody');
    if (never) {
      title = t('never');
      description = t('neverBody');
    } else if (historyUnknown) {
      title = t('unknownHistory');
      description = t('unknownHistoryBody');
    } else if (drep) {
      title = t('noMatches');
      description = t('noMatchesBody');
    }
    body = (
      <StatePanel
        title={title}
        actions={
          never || historyUnknown
            ? [{ children: t('browse'), href: PATHS.drepList }]
            : []
        }
      >
        {description}
      </StatePanel>
    );
  } else
    body = (
      <>
        <ul className="gap-space-5 flex min-w-0 flex-col">
          {rows.map((row) => (
            <li
              key={`${row.gov_action_proposal_id}:${row.view ?? row.delegation_period?.kind}:${row.delegation_period?.id ?? ''}`}
            >
              <ImpactVoteCard action={row} />
            </li>
          ))}
        </ul>
        {data.totalPages > 1 && (
          <Pagination
            page={data.currentPage}
            pageCount={data.totalPages}
            pageSize={data.itemsPerPage}
            getHref={(next) => impactHref(path, params, { page: next })}
            onPageChange={(next) => go({ page: next })}
            compactOnMobile
          />
        )}
      </>
    );
  let freshnessMessage = t('freshnessUnknown');
  if (freshness === 'stale') freshnessMessage = t('stale');
  if (error) freshnessMessage = t('refreshFailed');
  let announcement = '';
  if (unknownDrep) announcement = t('unknownDrep');
  else if (error) announcement = t(data ? 'refreshFailed' : 'failed');
  else if (data && freshness === 'stale') announcement = t('stale');
  return (
    <section
      ref={tab}
      aria-labelledby="impact-tab"
      className="gap-space-5 flex min-w-0 flex-col"
    >
      <h2 id="impact-tab" className="sr-only">
        {voter('impact')}
      </h2>
      <header>
        <h3
          ref={heading}
          tabIndex={-1}
          className={`type-title-md mb-space-2 ${focusRing}`}
        >
          {t(ownPage ? 'ownHeading' : 'heading')}
        </h3>
        <p className="type-body-small text-text-secondary">{t('intro')}</p>
      </header>
      {automatic && (
        <Alert
          kind="info"
          title={t('automaticTitle', { name: optionName })}
          announce={false}
        >
          {t(
            complete?.current_delegation.kind === 'always_no_confidence'
              ? 'automaticNoConfidence'
              : 'automaticAbstain',
          )}
        </Alert>
      )}
      {data && (error || freshness !== 'current') && (
        <div className="gap-space-3 flex flex-col">
          <Alert kind="warning" title={freshnessMessage} announce={false}>
            {t('keepRecord')}
          </Alert>
          <div>
            <Button onClick={checkAgain} pending={busy}>
              {t('checkAgain')}
            </Button>
          </div>
        </div>
      )}
      {data && missing && (
        <Alert kind="info" title={t('referenceMissing')} announce={false}>
          {t('referenceMissingBody')}
        </Alert>
      )}
      {data?.history.coverage === 'observed' && (
        <p className="type-caption text-text-secondary">
          {data.history.reason === 'deregistrations_unavailable'
            ? t('deregistrationsUnavailable')
            : t('observedHistory')}
        </p>
      )}
      <div
        data-impact-filter=""
        className="gap-space-4 flex min-w-0 flex-wrap items-center justify-between"
      >
        {loading ? (
          <Skeleton className="h-10 w-60" />
        ) : (
          (dreps.length > 0 || drep) && (
            <SelectButton
              label={t('drep')}
              showLabel
              options={[
                { value: 'all', label: t('allDreps') },
                ...dreps.map((item) => ({
                  value: item.id,
                  label: item.name || shortenDRepId(item.id),
                })),
                ...(unknownDrep
                  ? [{ value: drep, label: shortenDRepId(drep) }]
                  : []),
              ]}
              value={drep ? (selected?.id ?? drep) : 'all'}
              onValueChange={(value) =>
                go({ drep: value === 'all' ? '' : value })
              }
            />
          )
        )}
        <p role="status" className="type-body-small text-text-secondary">
          {loading ? t('loading') : unknownDrep ? '' : count}
          {data && busy ? ` · ${t('checking')}` : ''}
          <span className="sr-only">{announcement}</span>
        </p>
      </div>
      <div className="impact-layout">
        <div className="impact-main" data-impact-main="">
          {showTotals && (
            <ImpactTypeCard
              totals={data?.aggregates.byType ?? null}
              busy={loading}
            />
          )}
          <div
            className="impact-votes gap-space-5 flex min-w-0 flex-col"
            aria-busy={busy || undefined}
          >
            {body}
          </div>
        </div>
        <aside className="impact-side lg:sticky-rail" data-impact-side="">
          {showSummary && (
            <section
              aria-label={t('byDrep')}
              aria-busy={loading || undefined}
              className={`${impactCard} impact-by-drep`}
            >
              <h3 className="type-title-sm mb-space-4">{t('byDrep')}</h3>
              {loading ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                <ul className="gap-space-4 flex min-w-0 flex-col">
                  {automatic && (
                    <li>
                      <span className="type-label">{optionName}</span>{' '}
                      <Badge kind="neutral">{voter('current')}</Badge>
                    </li>
                  )}
                  {dreps.map((item) => {
                    const summary = complete?.summary.byDrep.find(
                      (row) =>
                        impactDrepKey(row.drep_id) === impactDrepKey(item.id),
                    );
                    let summaryText = summary
                      ? t('actionCount', { count: summary.actions })
                      : null;
                    if (item.unconfirmed) summaryText = t('datesUnconfirmed');
                    return (
                      <li
                        key={item.id}
                        className="gap-space-1 flex min-w-0 flex-col items-start"
                      >
                        <Link href={drepLinkPath(item.id)}>
                          <span
                            translate="no"
                            lang={sourceLanguage(item.name ?? '')}
                            className={!item.name ? 'font-mono' : undefined}
                          >
                            {item.name || shortenDRepId(item.id)}
                          </span>
                        </Link>
                        {item.current && (
                          <Badge kind="success">{t('currentDrep')}</Badge>
                        )}
                        <span className="type-caption text-text-secondary">
                          {summaryText}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          {showTotals && (
            <div className="impact-treasury">
              <ImpactTreasuryCard
                totals={data?.aggregates.treasury ?? null}
                busy={loading}
              />
            </div>
          )}
          <section
            aria-label={t('sources')}
            className={`${impactCard} impact-sources`}
          >
            <h3 className="type-title-sm mb-space-4">{t('sources')}</h3>
            <dl className="type-body-small gap-space-3 flex flex-col">
              <div>
                <dt className="type-label">{t('chainTitle')}</dt>
                <dd className="text-text-secondary">
                  {t('chainBody')} <NetworkLabel network={CONFIGURED_NETWORK} />
                </dd>
              </div>
              <div>
                <dt className="type-label">{t('periods')}</dt>
                <dd className="text-text-secondary">{t('periodsBody')}</dd>
              </div>
              <div>
                <dt className="type-label">{t('titles')}</dt>
                <dd className="text-text-secondary">{t('titlesBody')}</dd>
              </div>
              <div>
                <dt className="type-label">{t('fullAction')}</dt>
                <dd className="text-text-secondary">{t('fullActionBody')}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
      <BreadcrumbNotice>
        {data && (
          <p className="type-caption text-text-secondary gap-space-2 flex flex-wrap items-center">
            {t('onChain')} · <NetworkLabel network={CONFIGURED_NETWORK} /> ·{' '}
            {data.updatedAt ? (
              <>
                <DateValue value={data.updatedAt} />
                {' · '}
                <TimeOfDay value={data.updatedAt} />
              </>
            ) : (
              t('updateUnknown')
            )}
            {data.epoch !== null
              ? ` · ${t('recordEpoch', { epoch: data.epoch })}`
              : ''}
            {data.chainEpoch !== null
              ? ` · ${t('chainEpoch', { epoch: data.chainEpoch })}`
              : ''}
          </p>
        )}
      </BreadcrumbNotice>
    </section>
  );
}
