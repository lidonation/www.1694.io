'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import {
  accountDestinations,
  headerDestinations as routes,
} from '@/components/layout/header.types';
import {
  useAccountBoundSession,
  votingCenterKey,
} from '@/components/votingCenter/useVotingCenter';
import {
  getGovernanceActions,
  getGovernanceActionVotes,
} from '@/services/requests/governanceActions';
import { getDrepQueue } from '@/services/requests/votingCenter';
import {
  countdown,
  formatCountdown,
  publicOpenRows,
  unvotedOpenRows,
  type OpenActionRow,
} from '@/lib/homeOpenActions';

export const VOTE_IN_VOTING_CENTER = '/voting-center/vote';

const unavailable = (): never => {
  throw new Error('unavailable');
};

function usePublicRows(enabled: boolean) {
  return useQuery({
    queryKey: ['home-open-actions', 'public'],
    enabled,
    queryFn: async ({ signal }) => {
      const result = await getGovernanceActions(
        { q: '', status: 'voting', sort: 'ending', page: 1 },
        signal,
      );
      return result.kind === 'ok' ? publicOpenRows(result.data) : unavailable();
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
}

function Tally({ id }: { id: string }) {
  const t = useTranslations('homeOpenActions');
  const { data } = useQuery({
    queryKey: ['home-open-actions', 'tally', id],
    queryFn: async ({ signal }) => {
      const result = await getGovernanceActionVotes(
        id,
        { q: '', body: 'dreps', sort: 'power', page: 1 },
        { signal, pageSize: 1 },
      );
      return result.kind === 'ok' ? result.data.counts.dreps : unavailable();
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  if (!data) return <span className="text-text-secondary">–</span>;
  const { yes, no, abstain } = data;
  const cast = yes + no + abstain;
  return (
    <div data-open-action-tally>
      <div
        aria-hidden
        className="bg-surface-sunken flex h-2 w-44 max-w-full gap-0.5 overflow-hidden rounded-full"
      >
        {cast ? (
          <>
            <i className="bg-status-success" style={{ flex: yes }} />
            <i className="bg-status-danger" style={{ flex: no }} />
            <i className="bg-border-control" style={{ flex: abstain }} />
          </>
        ) : null}
      </div>
      <p className="type-body-small text-text-secondary mt-1">
        {t('tally', { yes, no, abstain })}
      </p>
    </div>
  );
}

// Each cell owns its clock so the per-second tick re-renders only this cell, not the table.
function Closes({ row }: { row: OpenActionRow }) {
  const t = useTranslations('homeOpenActions');
  const format = useFormatter();
  const now = useNow({ updateInterval: 1000 }).getTime();
  if (!row.closesAt) return <span className="text-text-secondary">–</span>;
  const date = new Date(row.closesAt);
  const left = countdown(row.closesAt, now);
  if (!left)
    return (
      <div>
        <span className="font-medium">
          {format.dateTime(date, { month: 'short', day: 'numeric' })}
        </span>
        {row.epoch !== null ? (
          <p className="type-body-small text-text-secondary mt-1">
            {t('epoch', { epoch: row.epoch })}
          </p>
        ) : null}
      </div>
    );
  return (
    <div data-open-action-countdown>
      <span className="font-mono font-semibold tabular-nums">
        {formatCountdown(left)}
      </span>
      <p className="type-body-small text-text-secondary mt-1">
        {format.dateTime(date, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'UTC',
          timeZoneName: 'short',
        })}
      </p>
    </div>
  );
}

function ActionsTable({ rows }: { rows: OpenActionRow[] }) {
  const t = useTranslations('homeOpenActions');
  const types = useTranslations('governanceReference.type');
  const cell =
    'border-border-subtle px-space-5 py-space-4 border-b align-middle';
  return (
    <div className="overflow-x-auto">
      <table className="type-body w-full min-w-[40rem] border-collapse text-left">
        <thead>
          <tr className="bg-surface-sunken text-text-secondary">
            {(['action', 'type', 'tally', 'closes'] as const).map((key) => (
              <th
                key={key}
                scope="col"
                className={`${cell} type-body-small font-semibold`}
              >
                {t(`column.${key}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-open-action={row.id}>
              <td className={cell}>
                <Link href={`${routes.onChain}/${encodeURIComponent(row.id)}`}>
                  {row.title?.trim() || t('untitled')}
                </Link>
              </td>
              <td className={cell}>
                {row.type ? types(actionTypeKeys[row.type]) : types('unknown')}
              </td>
              <td className={cell}>
                <Tally id={row.id} />
              </td>
              <td className={cell}>
                <Closes row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HomeOpenActions() {
  const t = useTranslations('homeOpenActions');
  const { session } = useAccountBoundSession();
  const drep = session.data?.role === 'drep' ? session.data : null;
  const settled = !session.isLoading;
  const queue = useQuery({
    queryKey: votingCenterKey(drep?.credential ?? '', 'queue'),
    queryFn: ({ signal }) => getDrepQueue(signal),
    enabled: Boolean(drep),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
  // A DRep whose queue cannot be read still sees the public list.
  const personal = Boolean(drep) && !queue.isError;
  const pub = usePublicRows(settled && !personal);
  const rows = personal
    ? queue.data && unvotedOpenRows(queue.data.actions)
    : pub.data;
  const loading = !settled || (personal ? queue.isLoading : pub.isLoading);
  const failed = !personal && pub.isError;
  const view = personal ? 'drep' : 'public';
  return (
    <section
      aria-labelledby="home-open-actions"
      className="border-border-subtle bg-surface-raised rounded-large overflow-hidden border"
      data-home-open-actions={view}
    >
      <div className="border-border-subtle gap-space-4 px-space-5 py-space-5 flex flex-col border-b md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h2
            id="home-open-actions"
            className="type-title-lg text-text-primary"
          >
            {t(`${view}.title`)}
          </h2>
          <p className="type-body text-text-secondary mt-space-2">
            {t(`${view}.body`)}
          </p>
        </div>
        <Button
          variant="secondary"
          href={`${routes.onChain}?status=voting&sort=ending`}
        >
          {t('all')}
        </Button>
      </div>
      {loading ? (
        <p
          className="type-body text-text-secondary px-space-5 py-space-6"
          role="status"
        >
          {t('loading')}
        </p>
      ) : null}
      {!loading && failed ? (
        <div className="px-space-5 py-space-6">
          <StatePanel title={t('error')}>{t('errorBody')}</StatePanel>
        </div>
      ) : null}
      {!loading && !failed && rows && rows.length > 0 ? (
        <ActionsTable rows={rows} />
      ) : null}
      {!loading && !failed && rows && rows.length === 0 ? (
        <div className="px-space-5 py-space-6">
          <StatePanel title={t(`${view}.emptyTitle`)}>
            {t(`${view}.emptyBody`)}
          </StatePanel>
        </div>
      ) : null}
      {!(personal && rows?.length === 0) ? (
        <div className="bg-action-primary text-action-on-primary gap-space-4 px-space-5 py-space-4 flex flex-col md:flex-row md:items-center md:justify-between">
          <p className="type-body">{t(`${view}.cta`)}</p>
          <Button
            variant="secondary"
            href={
              personal
                ? VOTE_IN_VOTING_CENTER
                : accountDestinations.votingCenter
            }
          >
            {t(`${view}.button`)}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
