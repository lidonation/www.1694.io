'use client';

import { useId, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useNow, useTranslations } from 'next-intl';
import { usePreferences } from '@/hooks/usePreferences';
import { dateValue } from '@/lib/valueFormatters';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import type { GovernanceSession } from '@/auth/governanceSession';
import { useAdaFormatter } from '@/components/formatting/Values';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { QueueTable } from '@/components/review/QueueTable';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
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
  readDraft,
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
}: {
  session: GovernanceSession;
  onSignOut: () => void;
}) {
  const t = useTranslations('votingCenter');
  const types = useTranslations('governanceReference.type');
  const ada = useAdaFormatter();
  const format = useFormatter();
  const closesIn = useClosesIn();
  const laterId = useId();
  const [filter, setFilter] = useState<StatusFilter>('all');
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
      (query.data?.actions ?? []).map((action) => ({
        ...action,
        queueStatus: queueStatus(
          action.status,
          readDraft(session.credential, action.action),
        ),
        hasRationale: Boolean(
          readRationaleDraft({
            network: CONFIGURED_NETWORK_ID,
            credential: session.credential,
            actionRef: action.action,
          })?.text.trim(),
        ),
      })),
    [query.data, session.credential],
  );
  const counts = countByFilter(rows.map((row) => row.queueStatus));
  const shown = orderQueue(
    rows.filter((row) => matchesFilter(row.queueStatus, filter)),
    order,
  );
  const drep = query.data?.drep;
  const total = drep?.delegators ?? 0;
  const typeLabel = (row: QueueAction) =>
    row.type ? types(actionTypeKeys[row.type]) : null;
  const share = (part: number, all: number) =>
    format.number(part / all, {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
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
          {t('signalled', {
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

  const renderBody = (): ReactNode => {
    if (query.isPending)
      return (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-64" />
        </LoadingPlaceholder>
      );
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
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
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
          <div className="flex flex-col gap-1 md:ms-auto md:items-end">
            <Button variant="secondary" disabled aria-describedby={laterId}>
              {t('voteOnSeveral')}
            </Button>
            <span id={laterId} className="type-caption text-text-secondary">
              {t('voteOnSeveralLater')}
            </span>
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
          <QueueTable<(typeof rows)[number]>
            caption={t('caption')}
            tableFrom="md"
            rows={shown}
            getRowKey={(row) => row.action}
            href={(row) =>
              `/voting-center/actions/${canonicalGovernanceActionId(row.action) ?? ''}`
            }
            title={(row) => row.title ?? t('review.untitled')}
            columns={[
              {
                key: 'action',
                header: t('columns.action'),
                cell: (row) => (
                  <span className="type-caption text-text-secondary">
                    {typeLabel(row)}
                  </span>
                ),
              },
              {
                key: 'closes',
                header: t('columns.closes'),
                cell: (row) => (
                  <span className="flex flex-col gap-0.5">
                    {row.closesAt ? (
                      <span className="type-body-strong">
                        {t('closesIn', { when: closesIn(row.closesAt) })}
                      </span>
                    ) : null}
                    <span className="type-caption text-text-secondary">
                      {t('epoch', { epoch: row.expiryEpoch })}
                    </span>
                  </span>
                ),
              },
              {
                key: 'delegators',
                header: t('columns.delegators'),
                cell: renderSignals,
              },
              {
                key: 'status',
                header: t('columns.status'),
                cell: (row) => (
                  <div className="flex flex-col gap-1">
                    <QueueStatusBadge status={row.queueStatus} />
                    {row.hasRationale && (
                      <span className="type-caption text-text-secondary">
                        {t('rationale.draftLabel')}
                      </span>
                    )}
                  </div>
                ),
              },
            ]}
          />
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
    <div className="base_container py-space-6 gap-space-5 flex min-w-0 flex-col wrap-anywhere">
      <VotingCenterCrumbs />
      <header className="flex flex-col gap-2">
        <h1 className="type-title-xl">{t('title')}</h1>
        {drep ? (
          <p className="type-body text-text-secondary">
            {t('lead', {
              name: drep.name ?? t('unnamed'),
              delegators: drep.delegators,
              stake: ada(lovelaceAsAda(drep.stakeLovelace), 'headline'),
            })}
          </p>
        ) : null}
      </header>
      {renderBody()}
      <div>
        <Button variant="text" onClick={onSignOut}>
          {t('signOut')}
        </Button>
      </div>
    </div>
  );
}
