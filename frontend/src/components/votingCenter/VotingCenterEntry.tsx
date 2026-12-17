'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { getGovernanceActions } from '@/services/requests/governanceActions';
import { useRouter } from '@/navigation';
import { VotingCenterCrumbs, useClosesIn } from './DrepQueue';
import { RoleBar } from './RoleBar';
import { DelegatorTabs } from './DelegatorTabs';
import { VotingCenter } from './VotingCenter';
import { useAccountBoundSession } from './useVotingCenter';
import './ballot.css';

function LiveActions() {
  const t = useTranslations('votingCenter');
  const reference = useTranslations('governanceReference');
  const closes = useClosesIn();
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
  return (
    <>
      <p className="type-label" role="status">
        {t('record.live')} ({totalItems}) · {t('orders.soonest')}
      </p>
      {stale && <p role="status">{t('read.stale')}</p>}
      {data.length ? (
        <div
          data-table-scroll
          role="region"
          tabIndex={0}
          aria-label={t('record.live')}
          className="pool-read-table min-w-0"
        >
          <table className="type-body-small w-full text-start">
            <caption className="sr-only">{t('record.live')}</caption>
            <thead className="type-caption text-text-secondary">
              <tr>
                <th scope="col">{t('columns.action')}</th>
                <th scope="col">{t('read.closes')}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className="wrap-anywhere">
                    <Link
                      href={`/cardano-governance-actions/${encodeURIComponent(row.id)}`}
                    >
                      {row.title ||
                        `${reference('titleUnavailable')} · ${row.id.slice(-10)}`}
                    </Link>
                    <span className="type-caption text-text-secondary mt-1 block font-normal">
                      {reference(`type.${actionTypeKeys[row.type]}`)}
                    </span>
                  </th>
                  <td>
                    {!row.expirationDate && (
                      <span
                        className="pool-read-field-label"
                        aria-hidden="true"
                      >
                        {t('read.closes')}
                      </span>
                    )}
                    {row.expirationDate && (
                      <strong>
                        {t('closesIn', { when: closes(row.expirationDate) })}
                      </strong>
                    )}
                    <span className="type-caption text-text-secondary block">
                      {row.expirationEpoch === null
                        ? t('read.unavailable')
                        : t('epoch', { epoch: row.expirationEpoch })}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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

export function VotingCenterEntry({ casting = false }: { casting?: boolean }) {
  const { session, stale } = useAccountBoundSession();
  const active = stale || session.isError ? null : session.data;
  const t = useTranslations('votingCenter');
  if (active?.role === 'spo' || active?.role === 'committee')
    return <VotingCenter />;
  return (
    <EntryMode
      key={active ? `${active.role}:${active.credential}` : 'visitor'}
      casting={casting}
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
  casting,
  signedIn,
  pending,
  failed,
  retry,
  roleBar,
  title,
}: {
  casting: boolean;
  signedIn: boolean;
  pending: boolean;
  failed: boolean;
  retry: () => void;
  roleBar: React.ReactNode;
  title: string;
}) {
  const router = useRouter();
  const cast = () => router.push('/voting-center/vote');
  const read = () => router.push('/voting-center');
  const [offline, setOffline] = useState<boolean>();
  const t = useTranslations('votingCenter');
  const wallet = useTranslations('walletSignIn');
  if (signedIn && !casting)
    return <VotingCenter onCast={cast} readFallback={<LiveActions />} />;
  if (casting && !signedIn)
    return (
      <>
        <div className="base_container py-space-3">
          <Button variant="text" onClick={read}>
            {t('read.view')}
          </Button>
        </div>
        <VotingCenter />
      </>
    );
  if (casting)
    return (
      <VotingCenter
        onRead={read}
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
              else cast();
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
