'use client';

import { Fragment, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { useRememberedView } from '@/hooks/useSettings';
import { roleQueueOrderSetting } from '@/lib/settings/definitions';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { SelectButton } from '@/components/ui/SelectButton';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import axios from '@/services/axiosInstance';
import { choice } from '@/services/requests/votingCenter';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import { useClosesIn } from './DrepQueue';
import { votingCenterKey } from './useVotingCenter';

const integer = z.number().int().nonnegative();
const roleQueue = z.object({
  totalLive: integer,
  pool: z
    .object({
      name: z.string().nullable(),
      ticker: z.string().nullable(),
      delegators: integer.nullable(),
      stakeLovelace: z.string().regex(/^\d+$/).nullable(),
    })
    .nullable(),
  actions: z.array(
    z.object({
      action: z.string(),
      type: z.enum([
        'treasury_withdrawals',
        'parameter_change',
        'hard_fork_initiation',
        'new_committee',
        'new_constitution',
        'no_confidence',
        'info_action',
      ]),
      title: z.string().nullable(),
      expiryEpoch: integer.nullable(),
      closesAt: z.iso.datetime().nullable(),
      vote: choice.nullish(),
      signals: z
        .object({
          count: integer,
          counts: z.object({ yes: integer, no: integer, abstain: integer }),
          measuredAmong: integer,
          tooClose: z.boolean(),
        })
        .nullable(),
    }),
  ),
});

export function PoolReadQueue({
  credential,
  entries,
  role,
}: {
  credential: string;
  role: 'spo' | 'committee';
  entries: BallotEntry[];
}) {
  const t = useTranslations('votingCenter');
  const types = useTranslations('governanceReference.type');
  const format = useFormatter();
  const closesIn = useClosesIn();
  const [filter, setFilter] = useState('eligible');
  const [order, setOrder] = useRememberedView(roleQueueOrderSetting);
  const query = useQuery({
    queryKey: votingCenterKey(credential, role, 'queue', 'read'),
    queryFn: async ({ signal }) =>
      roleQueue.parse(
        (await axios.get('/voting-center/role-votes/queue/read', { signal }))
          .data,
      ),
    retry: false,
  });
  if (query.isPending) return <p role="status">{t('loading')}</p>;
  if (query.isError)
    return (
      <div className="space-y-space-2">
        <p role="alert">{t('failed.body')}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('failed.retry')}
        </Button>
      </div>
    );
  const { pool, totalLive, actions } = query.data;
  const ballot = new Map(
    entries
      .filter((entry) => entry.inBallot)
      .map((entry) => [entry.action, entry.choice]),
  );
  const queued = actions.filter((row) => ballot.has(row.action)).length;
  const voted = actions.filter(
    (row) => row.vote && !ballot.has(row.action),
  ).length;
  const unlisted = Math.max(0, totalLive - actions.length);
  const visible = actions.filter(
    (row) =>
      filter === 'eligible' ||
      (filter === 'ballot'
        ? ballot.has(row.action)
        : row.vote && !ballot.has(row.action)),
  );
  if (order === 'latest')
    visible.sort((a, b) => (b.expiryEpoch ?? -1) - (a.expiryEpoch ?? -1));
  const committee = role === 'committee';
  const signalLabel = t(committee ? 'read.network' : 'read.signals');
  let name = pool?.ticker ?? credential;
  if (pool?.name) name = pool.name;
  if (pool?.name && pool.ticker) name = `${pool.name} [${pool.ticker}]`;
  const poolLine: ReactNode[] = [name];
  if (pool && pool.delegators !== null)
    poolLine.push(t('read.delegators', { count: pool.delegators }));
  if (pool && pool.stakeLovelace !== null)
    poolLine.push(
      t.rich(
        'read.stake',
        moneyValues({
          stake: { lovelace: pool.stakeLovelace, context: 'headline' },
        }),
      ),
    );
  return (
    <div className="gap-space-4 grid min-w-0">
      {pool && (
        <p className="type-body text-text-secondary wrap-anywhere">
          {poolLine.map((part, index) => (
            <Fragment key={index}>
              {index > 0 && ' · '}
              {part}
            </Fragment>
          ))}
        </p>
      )}
      <div className="gap-space-3 flex flex-wrap">
        <SelectButton
          label={t('statusLabel')}
          value={filter}
          onValueChange={setFilter}
          options={[
            {
              value: 'eligible',
              label: t('read.eligible', { count: actions.length }),
            },
            { value: 'ballot', label: t('read.inBallot', { count: queued }) },
            { value: 'voted', label: t('read.voted', { count: voted }) },
          ]}
        />
        <SelectButton
          label={t('orderLabel')}
          value={order}
          onValueChange={(value) =>
            setOrder(value === 'latest' ? 'latest' : 'soonest')
          }
          options={[
            { value: 'soonest', label: t('orders.soonest') },
            { value: 'latest', label: t('read.latest') },
          ]}
        />
      </div>
      <div className="type-body-small text-text-secondary space-y-space-1">
        <p role="status">
          {t(committee ? 'read.committeeSummary' : 'read.summary', {
            eligible: actions.length,
            total: totalLive,
            queued,
            voted,
          })}
        </p>
        {!committee && <p className="type-caption">{t('read.audience')}</p>}
      </div>
      {visible.length ? (
        <div
          data-table-scroll
          role="region"
          tabIndex={0}
          aria-label={t(committee ? 'read.committeeCaption' : 'read.caption')}
          className="pool-read-table min-w-0"
        >
          <table className="type-body-small w-full text-start">
            <caption className="sr-only">
              {t(committee ? 'read.committeeCaption' : 'read.caption')}
            </caption>
            <thead className="type-caption text-text-secondary">
              <tr>
                <th scope="col">{t('columns.action')}</th>
                <th scope="col">{t('read.closes')}</th>
                <th scope="col">{signalLabel}</th>
                <th scope="col">{t('columns.status')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const id = canonicalGovernanceActionId(row.action);
                const title = row.title ?? t('review.untitled');
                const draft = ballot.get(row.action);
                const signals = row.signals;
                const lead =
                  signals &&
                  choice.options.toSorted(
                    (a, b) => signals.counts[b] - signals.counts[a],
                  )[0];
                const share =
                  lead && signals?.count
                    ? format.number(signals.counts[lead] / signals.count, {
                        style: 'percent',
                        maximumFractionDigits: 1,
                      })
                    : '';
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
                        {types(row.type)}
                        {!committee &&
                          row.type === 'parameter_change' &&
                          ` · ${t('read.security')}`}
                      </span>
                    </th>
                    <td>
                      <span
                        className="pool-read-field-label"
                        aria-hidden="true"
                      >
                        {t('read.closes')}
                      </span>
                      {row.closesAt && (
                        <strong>
                          {t('closesIn', { when: closesIn(row.closesAt) })}
                        </strong>
                      )}
                      <span className="type-caption text-text-secondary block">
                        {row.expiryEpoch === null
                          ? t('read.unavailable')
                          : t('epoch', { epoch: row.expiryEpoch })}
                      </span>
                    </td>
                    <td>
                      <span
                        className="pool-read-field-label"
                        aria-hidden="true"
                      >
                        {signalLabel}
                      </span>
                      {signals ? (
                        <>
                          <strong>
                            {signals.count
                              ? t('signalled', {
                                  count: signals.count,
                                  total: signals.measuredAmong,
                                })
                              : t('noSignals')}
                          </strong>
                          {!!signals.count && lead && (
                            <span className="type-caption text-text-secondary mt-space-1 block">
                              {signals.tooClose
                                ? t('tooClose')
                                : t('leads', {
                                    choice: t(`choice.${lead}`),
                                    share,
                                  })}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="type-caption text-text-secondary">
                          {t('read.unavailable')}
                        </span>
                      )}
                    </td>
                    <td>
                      <span
                        className="pool-read-field-label"
                        aria-hidden="true"
                      >
                        {t('columns.status')}
                      </span>
                      {draft && (
                        <>
                          <Badge kind="info" mark="square">
                            {t('ballot.inBallot')}
                          </Badge>
                          <span className="type-caption text-text-secondary mt-space-1 block">
                            {t(`choice.${draft}`)}
                          </span>
                        </>
                      )}
                      {!draft && row.vote && (
                        <Badge kind="success" mark="dot">
                          {t('status.voted', {
                            choice: t(`choice.${row.vote}`),
                          })}
                        </Badge>
                      )}
                      {!draft && !row.vote && (
                        <span className="type-caption text-text-secondary">
                          {t(
                            row.vote === null
                              ? 'status.notStarted'
                              : 'read.unavailable',
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{t('read.empty')}</p>
      )}
      <div className="space-y-space-2">
        {unlisted > 0 && (
          <p className="type-caption text-text-secondary">
            {t(committee ? 'read.committeeExcluded' : 'read.excluded', {
              count: unlisted,
            })}
          </p>
        )}
        <Link href="/cardano-governance-actions?status=voting" arrow>
          {t('read.allLive')}
        </Link>
      </div>
    </div>
  );
}
