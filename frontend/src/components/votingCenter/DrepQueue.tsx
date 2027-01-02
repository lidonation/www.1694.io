'use client';

import { moneyValues } from '@/components/formatting/Money';
import { ActionListLoading } from '@/components/governance/ActionListLoading';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useNow, useTranslations } from 'next-intl';
import { useRememberedView } from '@/hooks/useSettings';
import { queueOrderSetting } from '@/lib/settings/definitions';
import { usePreferences } from '@/hooks/usePreferences';
import { dateValue } from '@/lib/valueFormatters';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import type { GovernanceSession } from '@/auth/governanceSession';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import type { CastRows } from './CastRow';
import { CastVoteCard } from './CastVoteCard';
import { pendingVotes } from './pendingVotes';
import { ActionWorkspace } from './ActionWorkspace';
import { Link } from '@/components/ui/Link';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import { StatePanel } from '@/components/ui/StatePanel';
import { Alert } from '@/components/ui/Alert';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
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
import {
  getDrepQueue,
  type QueueAction,
} from '@/services/requests/votingCenter';
import { QueueStatusBadge } from './statusBadge';
import { VoteReadiness } from './VoteReadiness';
import { ballotHasRationale } from '@/lib/votingCenter/readiness';
import { Ballot } from './Ballot';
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

import { actionTypes } from '@/lib/governanceActionParams';
import type { BallotRole } from '@/services/requests/votingCenterBallot';

type EligibleAction = {
  action: string;
  type: string;
  title?: string | null;
  expiryEpoch: number;
  closesAt?: string | null;
  withdrawalTotalLovelace?: string | null;
};

type QueueRow = QueueAction & Pick<EligibleAction, 'withdrawalTotalLovelace'>;

// The signing queue determines eligibility. Only enrich matching actions from the DRep read model.
function eligibleRows(
  items: EligibleAction[],
  details: QueueAction[] = [],
): QueueRow[] {
  const byId = new Map(details.map((row) => [row.action, row]));
  return items.map((item) => {
    const detail = byId.get(item.action);
    const title = detail?.title?.trim() || item.title?.trim() || item.action;
    const { withdrawalTotalLovelace } = item;
    if (detail) return { ...detail, title, withdrawalTotalLovelace };
    return {
      action: item.action,
      title,
      expiryEpoch: item.expiryEpoch,
      withdrawalTotalLovelace,
      type:
        actionTypes.find(
          (type) => type === item.type || actionTypeKeys[type] === item.type,
        ) ?? null,
      submittedAt: null,
      closesAt: item.closesAt ?? null,
      vote: null,
      status: { kind: 'open' },
      signals: {
        count: 0,
        yes: 0,
        no: 0,
        abstain: 0,
        lead: null,
        tooClose: false,
      },
    };
  });
}
export function DrepQueue({
  session,
  onSignOut,
  onCast,
  onRead,
  readFallback,
  castMode,
  signing,
}: {
  signing?: {
    role: BallotRole;
    actions: EligibleAction[];
    locked: boolean;
    detail: boolean;
  };
  onRead?: () => void;
  onCast?: () => void;
  readFallback?: ReactNode;
  castMode?: ReactNode;
  session: GovernanceSession;
  onSignOut?: () => void;
}) {
  const t = useTranslations('votingCenter');
  const role = signing?.role ?? 'drep';
  const ballot = useBallot(session.credential, role);
  const types = useTranslations('governanceReference.type');
  const format = useFormatter();
  const closesIn = useClosesIn();
  const [readFilter, setReadFilter] = useState<StatusFilter>('all');
  const [castFilter, setCastFilter] = useState<StatusFilter>('todo');
  const filter = onCast ? readFilter : castFilter;
  const setFilter = onCast ? setReadFilter : setCastFilter;
  const [selected, select] = useState<string>();
  const [openRows, setOpenRows] = useState<CastRows>({});
  const [order, setOrder] = useRememberedView(queueOrderSetting);
  const query = useQuery({
    queryKey: votingCenterKey(session.credential, 'queue'),
    queryFn: ({ signal }) => getDrepQueue(signal),
    enabled: role === 'drep',
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
  const rows = useMemo(
    () =>
      (signing
        ? eligibleRows(
            signing.actions,
            role === 'drep' ? query.data?.actions : [],
          )
        : ((query.data?.actions ?? []) as QueueRow[])
      ).map((action) => {
        const rationale =
          role === 'drep'
            ? readRationaleDraft({
                network: CONFIGURED_NETWORK_ID,
                credential: session.credential,
                actionRef: action.action,
              })
            : null;
        const entry = ballot.entries.find(
          (entry) => entry.action === action.action,
        );
        return {
          ...action,
          queueStatus: queueStatus(action.status, entry?.choice ?? null),
          hasEntry: Boolean(entry),
          hasRationale: Boolean(rationale?.text.trim() || rationale?.checklist),
          readiness: {
            vote: entry?.choice ?? null,
            rationale: ballotHasRationale(entry),
          },
        };
      }),
    [query.data, session.credential, ballot.entries, signing, role],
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
    const stake = moneyValues({
      stake: { lovelace: d.stakeLovelace, context: 'headline' },
    });
    return d.delegators === null
      ? t.rich('leadNoCount', { name, ...stake })
      : t.rich('lead', { name, delegators: d.delegators, ...stake });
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
      <span className="gap-space-1 flex flex-col">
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
    <CastVoteCard
      key={row.action}
      row={row}
      role={role}
      locked={signing?.locked}
      showSignals={
        !signing ||
        (role === 'drep' &&
          !!query.data?.actions.some((item) => item.action === row.action))
      }
      credential={session.credential}
      typeLabel={typeLabel(row)}
      epoch={query.data?.epoch}
      entries={pendingVotes(ballot.entries, rows)}
      listed={rows}
      rows={openRows}
      onRow={(name, open) => setOpenRows((was) => ({ ...was, [name]: open }))}
    />
  );

  const renderBody = (): ReactNode => {
    if (!signing && query.isPending)
      return <ActionListLoading label={t('loading')} />;
    if (!signing && query.isError)
      return (
        <div className="gap-space-4 flex max-w-[40rem] flex-col items-start">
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
        <div className="gap-space-3 grid grid-cols-2 items-end">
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
        {query.data && role === 'drep' && (
          <p className="type-body-small text-text-secondary" role="status">
            {t('summary', {
              live: rows.length,
              closing: rows.filter(
                (row) => row.expiryEpoch === query.data?.epoch,
              ).length,
              open: rows.filter(
                (row) =>
                  row.queueStatus.kind === 'notStarted' ||
                  row.queueStatus.kind === 'drafting',
              ).length,
              changed: counts.changed,
            })}
          </p>
        )}
        {shown.length && onCast ? (
          <div
            data-table-scroll
            role="region"
            tabIndex={0}
            aria-label={t('caption')}
            className="pool-read-table min-w-0"
          >
            <table className="type-body-small w-full text-start">
              <caption className="sr-only">{t('caption')}</caption>
              <thead className="type-caption text-text-secondary">
                <tr>
                  <th scope="col">{t('columns.action')}</th>
                  <th scope="col">{t('read.closes')}</th>
                  <th scope="col">{t('rationale.signals')}</th>
                  <th scope="col">{t('columns.status')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => {
                  const id = canonicalGovernanceActionId(row.action);
                  const title = row.title ?? t('review.untitled');
                  return (
                    <tr key={row.action}>
                      <th scope="row" className="wrap-anywhere">
                        {id ? (
                          <Link href={`/cardano-governance-actions/${id}`}>
                            {title}
                          </Link>
                        ) : (
                          title
                        )}
                        <span className="type-caption text-text-secondary mt-space-1 block font-normal">
                          {typeLabel(row)}
                        </span>
                      </th>
                      <td>
                        {row.closesAt && (
                          <strong>
                            {t('closesIn', { when: closesIn(row.closesAt) })}
                          </strong>
                        )}
                        <span className="type-caption text-text-secondary block">
                          {t('epoch', { epoch: row.expiryEpoch })}
                        </span>
                      </td>
                      <td>
                        <span
                          className="pool-read-field-label"
                          aria-hidden="true"
                        >
                          {t('rationale.signals')}
                        </span>
                        {renderSignals(row)}
                      </td>
                      <td>
                        <span
                          className="pool-read-field-label"
                          aria-hidden="true"
                        >
                          {t('columns.status')}
                        </span>
                        <QueueStatusBadge status={row.queueStatus} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : shown.length ? (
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
                <>
                  {row.withdrawalTotalLovelace && (
                    <span className="type-body-small">
                      {t.rich(
                        'requestAmount',
                        moneyValues({
                          amount: {
                            lovelace: row.withdrawalTotalLovelace,
                            context: 'plain',
                          },
                        }),
                      )}
                    </span>
                  )}
                  <span className="gap-space-2 flex flex-wrap items-center">
                    <QueueStatusBadge
                      status={row.queueStatus}
                      withLine={false}
                    />
                    {row.signals.count > 0 && renderSignals(row)}
                  </span>
                  {role === 'drep' &&
                    (row.queueStatus.kind === 'notStarted' ||
                      row.queueStatus.kind === 'drafting') && (
                      <VoteReadiness {...row.readiness} />
                    )}
                </>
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

  if (signing?.detail) return rows[0] ? renderRow(rows[0]) : null;
  if (signing)
    return (
      <div className="gap-space-5 flex min-w-0 flex-col">
        {drep && role === 'drep' && (
          <p className="type-body text-text-secondary">{drepLead(drep)}</p>
        )}
        {renderBody()}
      </div>
    );

  return (
    <div
      data-ballot-page
      className="ballot-page base_container py-space-6 gap-space-5 flex min-w-0 flex-col wrap-anywhere"
    >
      <VotingCenterCrumbs />
      <header className="gap-space-2 flex flex-col">
        <div className="gap-space-3 flex flex-wrap items-center justify-between">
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
        <div className="gap-space-5 flex min-w-0 flex-col">
          {renderBody()}
          {(query.isError || (query.isSuccess && !rows.length)) && readFallback}
        </div>
      ) : (
        <div className="gap-space-5 flex min-w-0 flex-col">
          <Ballot
            credential={session.credential}
            actions={query.data?.actions ?? []}
            awaitingQueue={!query.data}
            queue
          />
          {renderBody()}
        </div>
      )}
      <div className="gap-space-2 flex flex-wrap">
        {castMode}
        <Button variant="text" onClick={onSignOut}>
          {t('signOut')}
        </Button>
      </div>
    </div>
  );
}
