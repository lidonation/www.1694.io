'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { getGovernanceActions } from '@/services/requests/governanceActions';
import { openWalletMenu } from '@/components/roles/roleMenu';
import { VotingCenterCrumbs, useClosesIn } from './DrepQueue';
import { RoleBar } from './RoleBar';
import { DelegatorTabs } from './DelegatorTabs';
import { VotingCenter } from './VotingCenter';
import { useAccountBoundSession } from './useVotingCenter';
import { ActionWorkspace } from './ActionWorkspace';
import { ProposalContext } from './ProposalContext';
import './ballot.css';

function LiveActions() {
  const t = useTranslations('votingCenter');
  const reference = useTranslations('governanceReference');
  const closes = useClosesIn();
  const [selected, select] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['public-live-actions', page],
    queryFn: async ({ signal }) => {
      const result = await getGovernanceActions(
        { q: '', sort: 'ending', status: 'voting', page },
        signal,
      );
      if (result.kind !== 'ok') throw new Error('unavailable');
      return result.data;
    },
    retry: false,
  });
  if (query.isPending) return <p role="status">{t('loading')}</p>;
  if (query.isError)
    return (
      <div className="space-y-2">
        <p role="alert">{t('failed.title')}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('failed.retry')}
        </Button>
        {page > 1 && (
          <Button variant="text" onClick={() => setPage(page - 1)}>
            {t('reply.previous')}
          </Button>
        )}
      </div>
    );
  const { data, totalPages, totalItems, stale } = query.data;
  const active = data.find((row) => row.id === selected) ?? data[0];
  const title = (row: typeof active) =>
    row.title || `${reference('titleUnavailable')} · ${row.id.slice(-10)}`;
  const meta = (row: typeof active) => (
    <>
      {reference(`type.${actionTypeKeys[row.type]}`)} ·{' '}
      {row.expirationDate && (
        <>{t('closesIn', { when: closes(row.expirationDate) })} · </>
      )}
      {row.expirationEpoch === null
        ? t('read.unavailable')
        : t('epoch', { epoch: row.expirationEpoch })}
    </>
  );
  return (
    <>
      <p className="type-label" role="status">
        {t('record.live')} ({totalItems}) · {t('orders.soonest')}
      </p>
      {stale && <p role="status">{t('read.stale')}</p>}
      {active ? (
        <ActionWorkspace
          label={t('record.live')}
          selected={active.id}
          onSelect={select}
          tiles={data.map((row) => ({
            id: row.id,
            title: title(row),
            meta: meta(row),
          }))}
        >
          <h2 className="type-title-md">
            <Link
              href={`/cardano-governance-actions/${encodeURIComponent(active.id)}`}
            >
              {title(active)}
            </Link>
          </h2>
          <p className="type-caption text-text-secondary">{meta(active)}</p>
          <ProposalContext
            action={active.id}
            epoch={query.data.epoch ?? undefined}
            entries={[]}
            expanded={expanded}
            onExpand={setExpanded}
          />
        </ActionWorkspace>
      ) : (
        <p>{page === 1 ? t('empty.title') : t('read.empty')}</p>
      )}
      {(page > 1 || totalPages > 1) && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            {t('reply.previous')}
          </Button>
          <span>
            {page} / {Math.max(page, totalPages)}
          </span>
          <Button
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            {t('reply.next')}
          </Button>
        </div>
      )}
      <div>
        <Link href="/cardano-governance-actions?status=voting" arrow>
          {t('read.allLive')}
        </Link>
      </div>
    </>
  );
}

export function VotingCenterEntry() {
  const { session, stale } = useAccountBoundSession();
  const active = stale || session.isError ? null : session.data;
  const t = useTranslations('votingCenter');
  if (active?.role === 'spo' || active?.role === 'committee')
    return <VotingCenter />;
  return (
    <EntryMode
      key={active ? `${active.role}:${active.credential}` : 'visitor'}
      signedIn={active?.role === 'drep'}
      pending={session.isPending || stale}
      failed={session.isError}
      retry={() => void session.refetch()}
      roleBar={
        active ? (
          <>
            <RoleBar session={active} />
            {active.role === 'delegator' && (
              <div className="base_container">
                <DelegatorTabs />
              </div>
            )}
          </>
        ) : null
      }
      title={t('title')}
    />
  );
}

function EntryMode({
  signedIn,
  pending,
  failed,
  retry,
  roleBar,
  title,
}: {
  signedIn: boolean;
  pending: boolean;
  failed: boolean;
  retry: () => void;
  roleBar: React.ReactNode;
  title: string;
}) {
  const [casting, setCasting] = useState(false);
  const [offline, setOffline] = useState<boolean>();
  const t = useTranslations('votingCenter');
  const wallet = useTranslations('walletSignIn');
  if (signedIn && !casting)
    return (
      <VotingCenter
        onCast={() => setCasting(true)}
        readFallback={<LiveActions />}
      />
    );
  if (casting && signedIn)
    return (
      <VotingCenter
        onRead={() => setCasting(false)}
        offlineCasting={offline}
        castMode={(usingOffline) => (
          <Button variant="text" onClick={() => setOffline(!usingOffline)}>
            {usingOffline ? t('roleSigning.wallet') : wallet('fileTab')}
          </Button>
        )}
      />
    );
  return (
    <>
      {roleBar}
      {/* Keep the footer out of the first viewport even with no action rows. */}
      <section className="base_container py-space-6 grid min-h-svh min-w-0 content-start gap-4">
        <VotingCenterCrumbs />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="type-title-xl">{title}</h1>
          <Button
            disabled={pending}
            onClick={() => {
              if (failed) retry();
              else openWalletMenu('roles');
            }}
          >
            {failed ? t('failed.retry') : t('read.edit')}
          </Button>
        </div>
        {failed && <p role="alert">{t('read.sessionFailed')}</p>}
        <LiveActions />
      </section>
    </>
  );
}
