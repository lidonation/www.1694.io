'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { endGovernanceSession } from '@/auth/governanceSession';
import { openWalletMenu } from '@/components/roles/roleMenu';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { SelectButton } from '@/components/ui/SelectButton';
import { ipfsRationaleUrl } from '@/lib/votingCenterRationale';
import { rationaleFileUrl } from '@/lib/governanceReference';
import { Link as TextLink } from '@/components/ui/Link';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { Link } from '@/navigation';
import {
  getDelegatorRecord,
  recordStatuses,
  type DelegatorRecord as RecordData,
  type RecordStatus,
} from '@/services/requests/delegatorRecord';
import { responseStatus } from '@/services/requests/votingCenter';
import { getRecordReplies } from '@/services/requests/votingCenterReplies';
import { DrepMatchPanel } from './DrepMatchPanel';
import { DelegatorTabs } from './DelegatorTabs';
import { VotingCenterCrumbs } from './DrepQueue';
import { useAccountBoundSession, votingCenterKey } from './useVotingCenter';

type Period = RecordData['periods'][number];
const drepName = (period: Period) => period.name ?? period.drep;
const card =
  'rounded-large border border-border-subtle bg-surface-raised p-space-4 sm:p-space-5';

function Alignment({ period }: { period: Period }) {
  const t = useTranslations('votingCenter.record');
  const format = useFormatter();
  const { matched, different } = period.counts;
  const total = matched + different;
  return total
    ? t('share', {
        share: format.number(matched / total, {
          style: 'percent',
          maximumFractionDigits: 0,
        }),
        matched,
        total,
      })
    : t('noComparison');
}

export function RecordContents({ data }: { data: RecordData }) {
  const t = useTranslations('votingCenter.record');
  const center = useTranslations('votingCenter');
  const types = useTranslations('governanceReference.type');
  const format = useFormatter();
  const [filter, setFilter] = useState<'all' | RecordStatus>('all');
  const [limit, setLimit] = useState(8);
  const current = data.periods.find((p) => p.id === data.currentPeriod)!;
  const nowName = drepName(current);
  const earlier = data.periods.filter((p) => p.id !== current.id);
  const filtered = data.actions.filter(
    (a) => filter === 'all' || a.status === filter,
  );
  const groups = new Map<string, RecordData['actions']>();
  for (const action of filtered.slice(0, limit)) {
    const group = groups.get(action.period) ?? [];
    if (!groups.has(action.period)) groups.set(action.period, group);
    group.push(action);
  }
  return (
    <>
      <section className={`${card} gap-space-4 grid break-words`}>
        <h2 className="type-title-md">{t('alignment', { drep: nowName })}</h2>
        <p className="type-title-sm">
          <Alignment period={current} />
        </p>
        <dl className="gap-space-3 grid grid-cols-2 md:grid-cols-4">
          {recordStatuses.map((status) => (
            <div
              key={status}
              className="rounded-medium bg-surface-sunken p-space-3"
            >
              <dt>{t(`status.${status}`, { drep: nowName })}</dt>
              <dd className="type-title-sm">
                {format.number(current.counts[status])}
              </dd>
            </div>
          ))}
        </dl>
        <p>{t('rule')}</p>
        {earlier.length > 0 && (
          <ul className="ps-space-5 list-disc">
            {earlier.map((p) => (
              <li key={p.id}>
                {t('earlier', {
                  drep: drepName(p),
                  from: p.fromEpoch,
                  to: p.toEpoch ?? p.fromEpoch,
                })}
                {' · '}
                <Alignment period={p} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.actions.length === 0 ? (
        <p>{t('empty')}</p>
      ) : (
        <section className="gap-space-4 grid">
          <h2 className="type-title-md">{t('answers')}</h2>
          <div className="justify-self-start">
            <SelectButton
              label={t('filter')}
              value={filter}
              onValueChange={(value) => {
                setFilter(value as 'all' | RecordStatus);
                setLimit(8);
              }}
              options={['all', ...recordStatuses].map((value) => ({
                value,
                label: value === 'all' ? t('all') : t(`badge.${value}`),
              }))}
            />
          </div>
          <p role="status" className={filtered.length ? 'sr-only' : undefined}>
            {filtered.length
              ? t('shown', {
                  shown: Math.min(limit, filtered.length),
                  total: filtered.length,
                })
              : t('noMatch')}
          </p>
          {data.periods.map((period) => {
            const actions = groups.get(period.id);
            if (!actions) return null;
            const drep = drepName(period);
            return (
              <section key={period.id} className="gap-space-3 grid break-words">
                <h3 className="type-title-sm">
                  {period.toEpoch === null
                    ? t('since', { drep, from: period.fromEpoch })
                    : t('period', {
                        drep,
                        from: period.fromEpoch,
                        to: period.toEpoch,
                      })}
                </h3>
                <ul role="list" className="gap-space-3 grid">
                  {actions.map((action) => {
                    const anchor = ipfsRationaleUrl.safeParse(action.rationale);
                    const rationale = anchor.success
                      ? rationaleFileUrl(anchor.data)
                      : null;
                    return (
                      <li
                        key={action.action}
                        className={`${card} gap-space-2 grid`}
                      >
                        <h4 className="type-title-sm">
                          {action.title ?? center('review.untitled')}
                        </h4>
                        {action.type && (
                          <p>{types(actionTypeKeys[action.type])}</p>
                        )}
                        {action.closesAt && (
                          <p>
                            {t(
                              action.status === 'waiting'
                                ? 'closes'
                                : 'deadline',
                              {
                                date: format.dateTime(
                                  new Date(action.closesAt),
                                  { dateStyle: 'medium', timeZone: 'UTC' },
                                ),
                              },
                            )}
                          </p>
                        )}
                        <p>
                          {t('you', {
                            choice: center(`choice.${action.answer}`),
                          })}
                        </p>
                        <p>
                          {t('theirVote', {
                            drep,
                            choice: action.vote
                              ? center(`choice.${action.vote}`)
                              : t(
                                  action.status === 'waiting'
                                    ? 'notYet'
                                    : 'noVote',
                                ),
                          })}
                        </p>
                        <div>
                          <Badge
                            kind={
                              action.status === 'matched'
                                ? 'success'
                                : action.status === 'different'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {t(`badge.${action.status}`)}
                          </Badge>
                        </div>
                        {rationale ? (
                          <a className="underline" href={rationale}>
                            {t('rationale')}
                          </a>
                        ) : (
                          <p>{t('noRationale')}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {filtered.length > limit && (
            <div>
              <Button
                variant="secondary"
                onClick={() => setLimit((size) => size + 10)}
              >
                {t('more')}
              </Button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function RecordSignIn() {
  const t = useTranslations('votingCenter.record');
  return (
    <div className="gap-space-3 grid justify-items-start">
      <p>{t('signIn')}</p>
      <Button onClick={() => openWalletMenu('roles')}>{t('signInLink')}</Button>
    </div>
  );
}

function RecordState({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('votingCenter.record');
  const status = responseStatus(error);
  if (status === 401) return <RecordSignIn />;
  if (status === 403)
    return (
      <p>
        {t('noDelegation')}{' '}
        <Link className="underline" href="/dreps/list">
          {t('findDrep')}
        </Link>
      </p>
    );
  return (
    <Alert kind="danger" title={t('failed')}>
      <Button variant="secondary" onClick={retry}>
        {t('retry')}
      </Button>
    </Alert>
  );
}

export function DelegatorRecord() {
  const t = useTranslations('votingCenter.record');
  const center = useTranslations('governanceSignIn');
  const { session, setSession, stale } = useAccountBoundSession();
  const [openedAt] = useState(() => Date.now());
  const [leaving, setLeaving] = useState(false);
  const identity = session.data?.role === 'delegator' ? session.data : null;
  const record = useQuery({
    queryKey: votingCenterKey(
      identity?.credential ?? '',
      'record',
      identity?.delegatedTo,
    ),
    queryFn: ({ signal }) => getDelegatorRecord(identity!.credential, signal),
    enabled: !!identity && !session.isFetching && !stale && !leaving,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return (
    <div className="base_container py-space-6 gap-space-5 grid">
      <VotingCenterCrumbs current={t('title')} />
      <h1 className="type-title-xl">{t('title')}</h1>
      {(!session.data || identity) && <DelegatorTabs record />}
      {session.isPending || session.isFetching || stale || leaving ? (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-40" />
        </LoadingPlaceholder>
      ) : session.isError ? (
        <RecordState
          error={session.error}
          retry={() => void session.refetch()}
        />
      ) : session.data && !identity ? (
        <p>
          {t('wrongRole')}{' '}
          <Link className="underline" href="/voting-center">
            {t('live')}
          </Link>
        </p>
      ) : !session.data ? (
        <RecordSignIn />
      ) : record.isError ? (
        <RecordState error={record.error} retry={() => void record.refetch()} />
      ) : record.data && identity ? (
        <>
          <div className="gap-space-3 flex flex-wrap items-center justify-between">
            <p className="break-all">
              {t('signedIn', { address: identity.credential })}
            </p>
            <Button
              variant="text"
              onClick={async () => {
                setLeaving(true);
                try {
                  await endGovernanceSession();
                  setSession(null);
                } catch {
                  // The session recheck below determines what is still authorized.
                } finally {
                  await session.refetch();
                  setLeaving(false);
                }
              }}
            >
              {center('disconnect')}
            </Button>
          </div>
          <div className="gap-space-5 grid items-start lg:grid-cols-[minmax(0,1fr)_432px]">
            <div className="gap-space-5 grid min-w-0">
              <RecordContents key={identity.credential} data={record.data} />
            </div>
            <DrepMatchPanel
              key={identity.credential}
              credential={identity.credential}
              currentId={
                record.data.periods.find(
                  (period) => period.id === record.data!.currentPeriod,
                )!.drep
              }
              closedAnswers={
                record.data.actions.filter((action) =>
                  action.closesAt
                    ? Date.parse(action.closesAt) <= openedAt
                    : action.status === 'didNotVote',
                ).length
              }
            />
          </div>
        </>
      ) : (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-40" />
        </LoadingPlaceholder>
      )}
      {identity && !session.isFetching && !stale && !leaving && (
        <Replies
          key={`${identity.credential}:${identity.delegatedTo ?? ''}`}
          credential={identity.credential}
        />
      )}
    </div>
  );
}

function Replies({ credential }: { credential: string }) {
  const t = useTranslations('votingCenter.reply');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: votingCenterKey(credential, 'record-replies', page),
    queryFn: ({ signal }) => getRecordReplies(credential, page, signal),
    retry: false,
    gcTime: 0,
  });
  return (
    <section className="gap-space-4 flex w-full max-w-3xl min-w-0 flex-col items-start">
      <h2 className="type-title-md">{t('recordReplies')}</h2>
      {query.isFetching && <p role="status">{t('loading')}</p>}
      {query.isError && !query.isFetching && (
        <>
          <Alert kind="danger" title={t('loadError')}>
            {t('tryAgain')}
          </Alert>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        </>
      )}
      {query.isSuccess && !query.isFetching && (
        <>
          {!query.data.replies.length && <p>{t('emptyRecord')}</p>}
          {query.data.replies.length > 0 && (
            <ul className="gap-space-3 grid w-full">
              {query.data.replies.map((reply) => {
                const id = canonicalGovernanceActionId(reply.action);
                return (
                  <li
                    key={reply.id}
                    className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-4 flex min-w-0 flex-col border wrap-anywhere"
                  >
                    <h3 className="type-title-sm">
                      {id ? (
                        <TextLink href={`${governanceActionPath}/${id}`}>
                          {reply.title ?? id}
                        </TextLink>
                      ) : (
                        (reply.title ?? reply.action)
                      )}
                    </h3>
                    <p className="type-body-small whitespace-pre-wrap">
                      {reply.text}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {(page > 1 || query.data.hasMore) && (
            <div className="gap-space-2 flex flex-wrap">
              <Button
                variant="secondary"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {t('previous')}
              </Button>
              <Button
                variant="secondary"
                disabled={!query.data.hasMore}
                onClick={() => setPage(page + 1)}
              >
                {t('next')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
