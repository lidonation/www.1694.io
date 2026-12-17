'use client';

import { ActionListLoading } from '@/components/governance/ActionListLoading';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useNow, useTranslations } from 'next-intl';
import { usePreferences } from '@/hooks/usePreferences';
import { dateValue } from '@/lib/valueFormatters';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import type { GovernanceSession } from '@/auth/governanceSession';
import { useAdaFormatter } from '@/components/formatting/Values';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { Modal } from '@/components/ui/Modal';
import { pendingVotes } from './pendingVotes';
import { ActionWorkspace } from './ActionWorkspace';
import { ProposalContext } from './ProposalContext';
import { Link } from '@/components/ui/Link';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import { StatePanel } from '@/components/ui/StatePanel';
import { Alert } from '@/components/ui/Alert';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
  lovelaceAsAda,
  countByFilter,
  matchesFilter,
  orderQueue,
  queueOrders,
  queueStatus,
  statusFilters,
  type QueueOrder,
  type StatusFilter,
} from '@/lib/votingCenter';
import { readRationaleDraft } from '@/lib/votingCenterRationale';
import { BallotRationaleDraft } from './BallotRationaleDraft';
import {
  getDrepQueue,
  type QueueAction,
} from '@/services/requests/votingCenter';
import { QueueStatusBadge } from './statusBadge';
import { Ballot } from './Ballot';
import { BallotChoiceControls } from './BallotChoiceControls';
import { useBallot } from './useBallot';
import { votingCenterKey } from './useVotingCenter';

/** When an action closes, as the reader's date preference shows dates. */
export function useClosesIn() {
  const locale = useLocale();
  const { preferences } = usePreferences();
  const now = useNow({ updateInterval: 60_000 });
  return (closesAt: string) =>
    dateValue(closesAt, locale, preferences.dates, now.getTime());
}

export function VotingCenterCrumbs({ current }: { current?: string }) {
  const t = useTranslations('votingCenter');
  return (
    <Breadcrumbs
      items={[
        { label: t('home'), href: '/', hideOnPhone: true },
        current
          ? { label: t('title'), href: '/voting-center' }
          : { label: t('title') },
        ...(current ? [{ label: current }] : []),
      ]}
    />
  );
}

/** Spec 20, section 5: the DRep's live actions, closing soonest first. */
export function DrepQueue({
  session,
  onSignOut,
  onCast,
  onRead,
  readFallback,
  castMode,
}: {
  onRead?: () => void;
  onCast?: () => void;
  readFallback?: ReactNode;
  castMode?: ReactNode;
  session: GovernanceSession;
  onSignOut: () => void;
}) {
  const t = useTranslations('votingCenter');
  const ballot = useBallot(session.credential);
  const types = useTranslations('governanceReference.type');
  const ada = useAdaFormatter();
  const format = useFormatter();
  const closesIn = useClosesIn();
  const [readFilter, setReadFilter] = useState<StatusFilter>('all');
  const [castFilter, setCastFilter] = useState<StatusFilter>('todo');
  const filter = onCast ? readFilter : castFilter;
  const setFilter = onCast ? setReadFilter : setCastFilter;
  const [selected, select] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [order, setOrder] = useState<QueueOrder>('soonest');
  const query = useQuery({
    queryKey: votingCenterKey(session.credential, 'queue'),
    queryFn: ({ signal }) => getDrepQueue(signal),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
  const rows = useMemo(
    () =>
      (query.data?.actions ?? []).map((action) => {
        const rationale = readRationaleDraft({
          network: CONFIGURED_NETWORK_ID,
          credential: session.credential,
          actionRef: action.action,
        });
        const entry = ballot.entries.find(
          (entry) => entry.action === action.action,
        );
        return {
          ...action,
          queueStatus: queueStatus(action.status, entry?.choice ?? null),
          hasEntry: Boolean(entry),
          hasRationale: Boolean(rationale?.text.trim() || rationale?.checklist),
        };
      }),
    [query.data, session.credential, ballot.entries],
  );
  const counts = countByFilter(rows.map((row) => row.queueStatus));
  const shown = orderQueue(
    rows.filter((row) => matchesFilter(row.queueStatus, filter)),
    order,
  );
  const active = shown.find((row) => row.action === selected) ?? shown[0];
  const drep = query.data?.drep;
  const total = drep?.delegators ?? null;
  const typeLabel = (row: QueueAction) =>
    row.type ? types(actionTypeKeys[row.type]) : null;
  const share = (part: number, all: number) =>
    format.number(part / all, {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  // The delegator count and stake are left out while the gateway cannot give them.
  const drepLead = (d: NonNullable<typeof drep>) => {
    const name = d.name ?? t('unnamed');
    if (d.stakeLovelace === null) return name;
    const stake = ada(lovelaceAsAda(d.stakeLovelace), 'headline');
    return d.delegators === null
      ? t('leadNoCount', { name, stake })
      : t('lead', { name, delegators: d.delegators, stake });
  };
  const renderLead = ({ signals }: QueueAction) => {
    if (signals.tooClose || !signals.lead) return t('tooClose');
    return t('leads', {
      choice: t(`choice.${signals.lead}`),
      share: share(signals[signals.lead], signals.count),
    });
  };
  const renderSignals = (row: QueueAction) => {
    if (!row.signals.count)
      return <span className="text-text-secondary">{t('noSignals')}</span>;
    return (
      <span className="flex flex-col gap-0.5">
        <span className="type-body-strong">
          {total === null
            ? t('signalledCount', { count: row.signals.count })
            : t('signalled', {
                count: row.signals.count,
                total: Math.max(total, row.signals.count),
              })}
        </span>
        <span className="type-caption text-text-secondary">
          {renderLead(row)}
        </span>
      </span>
    );
  };

  const renderRow = (row: (typeof rows)[number]) => (
    <div key={row.action} className="contents">
      <h2 className="type-title-md">
        <Link
          href={`${onCast ? '/cardano-governance-actions' : '/voting-center/actions'}/${canonicalGovernanceActionId(row.action) ?? ''}`}
        >
          {row.title ?? t('review.untitled')}
        </Link>
      </h2>
      <div className="flex flex-wrap justify-between gap-2">
        <span className="type-caption text-text-secondary">
          {typeLabel(row)}
        </span>
        <span className="type-caption text-text-secondary">
          {row.closesAt
            ? t('closesIn', { when: closesIn(row.closesAt) })
            : t('epoch', { epoch: row.expiryEpoch })}
        </span>
      </div>
      <ProposalContext
        action={row.action}
        epoch={query.data?.epoch}
        entries={onCast ? [] : pendingVotes(ballot.entries, rows)}
        expanded={expanded}
        onExpand={setExpanded}
      >
        {renderSignals(row)}
        <QueueStatusBadge status={row.queueStatus} />
        {!onCast && (
          <>
            <BallotChoiceControls
              credential={session.credential}
              action={row.action}
              previousChoice={row.vote?.choice}
            />
            {row.hasEntry && (
              <Modal
                size="rationale"
                title={t('ballot.rationaleLabel')}
                trigger={
                  <Button variant="secondary">
                    {t('ballot.rationaleLabel')}
                  </Button>
                }
              >
                <BallotRationaleDraft
                  credential={session.credential}
                  action={row.action}
                />
              </Modal>
            )}
            {row.hasRationale && !row.hasEntry && (
              <span className="type-caption text-text-secondary">
                {t('rationale.draftLabel')}
              </span>
            )}
          </>
        )}
      </ProposalContext>
    </div>
  );

  const renderBody = (): ReactNode => {
    if (query.isPending) return <ActionListLoading label={t('loading')} />;
    if (query.isError)
      return (
        <div className="flex max-w-[40rem] flex-col items-start gap-4">
          <Alert kind="danger" title={t('failed.title')}>
            {t('failed.body')}
          </Alert>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('failed.retry')}
          </Button>
        </div>
      );
    if (!rows.length)
      return (
        <div className="max-w-[40rem]">
          <StatePanel
            headingLevel={2}
            title={t('empty.title')}
            actions={[
              {
                href: `/dreps/${encodeURIComponent(session.credential)}`,
                children: t('empty.action'),
              },
            ]}
          >
            {t('empty.body')}
          </StatePanel>
        </div>
      );
    return (
      <>
        <div className="grid grid-cols-2 items-end gap-3">
          <div className="min-w-0">
            <SelectButton
              label={t('statusLabel')}
              labelAboveOnMobile
              value={filter}
              onValueChange={(value) => setFilter(value as StatusFilter)}
              options={statusFilters.map((value) => ({
                value,
                label: t(`filters.${value}`, { count: counts[value] }),
              }))}
            />
          </div>
          <div className="min-w-0">
            <SelectButton
              label={t('orderLabel')}
              labelAboveOnMobile
              value={order}
              onValueChange={(value) => setOrder(value as QueueOrder)}
              options={queueOrders.map((value) => ({
                value,
                label: t(`orders.${value}`),
              }))}
            />
          </div>
        </div>
        <p className="type-body-small text-text-secondary" role="status">
          {t('summary', {
            live: rows.length,
            closing: rows.filter((row) => row.expiryEpoch === query.data.epoch)
              .length,
            open: rows.filter(
              (row) =>
                row.queueStatus.kind === 'notStarted' ||
                row.queueStatus.kind === 'drafting',
            ).length,
            changed: counts.changed,
          })}
        </p>
        {shown.length ? (
          <ActionWorkspace
            label={t('caption')}
            selected={active.action}
            onSelect={select}
            tiles={shown.map((row) => ({
              id: row.action,
              title: row.title ?? t('review.untitled'),
              meta: (
                <>
                  {typeLabel(row)} ·{' '}
                  {row.closesAt
                    ? closesIn(row.closesAt)
                    : t('epoch', { epoch: row.expiryEpoch })}
                </>
              ),
              footer: (
                <span className="flex flex-wrap items-center gap-2">
                  <QueueStatusBadge status={row.queueStatus} withLine={false} />
                  {row.signals.count > 0 && (
                    <span className="type-caption">
                      {t('signalledCount', { count: row.signals.count })}
                    </span>
                  )}
                </span>
              ),
            }))}
          >
            {renderRow(active)}
          </ActionWorkspace>
        ) : (
          <StatePanel headingLevel={2} title={t('filteredEmpty')}>
            {t('legend')}
          </StatePanel>
        )}
        <p className="type-caption text-text-secondary max-w-[47.5rem]">
          {t('legend')}
        </p>
      </>
    );
  };

  return (
    <div
      data-ballot-page
      className="ballot-page base_container py-space-6 gap-space-5 flex min-w-0 flex-col wrap-anywhere"
    >
      <VotingCenterCrumbs />
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="type-title-xl">{t('title')}</h1>
          {onCast && <Button onClick={onCast}>{t('read.edit')}</Button>}
          {onRead && (
            <Button
              variant="secondary"
              disabled={ballot.saving}
              onClick={onRead}
            >
              {t('read.view')}
            </Button>
          )}
        </div>
        {drep ? (
          <p className="type-body text-text-secondary">{drepLead(drep)}</p>
        ) : null}
      </header>
      {onCast ? (
        <div className="flex min-w-0 flex-col gap-5">
          {renderBody()}
          {(query.isError || (query.isSuccess && !rows.length)) && readFallback}
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-5">
          <Ballot
            credential={session.credential}
            actions={query.data?.actions ?? []}
            awaitingQueue={!query.data}
            queue
          />
          {renderBody()}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {castMode}
        <Button variant="text" onClick={onSignOut}>
          {t('signOut')}
        </Button>
      </div>
    </div>
  );
}
