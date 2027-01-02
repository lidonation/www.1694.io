'use client';
import { Money, moneyValues } from '@/components/formatting/Money';
import { linksCatalyst } from '@/lib/catalystProposals';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslations, useFormatter } from 'next-intl';
import { Link } from '@/navigation';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { entityPath } from '@/lib/entityRoutes';
import { CatalystProposalsPanel } from '@/components/catalyst/CatalystProposalsPanel';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { CastIcon } from './CastIcon';
import { getTreasuryAnalytics } from '@/services/requests/getTreasuryAnalytics';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import type { ActionCards } from '@/services/requests/governanceActionCards.contract';
import { actionDetail } from './actionDetail';
import { CastRow, type CastRows } from './CastRow';
import { WhoIsAsking, type ListedAction } from './WhoIsAsking';

function requested(t: ActionCards['treasury']) {
  if (t?.withdrawalsAvailability !== 'measured' || !t.withdrawals.length)
    return null;
  return t.withdrawals.reduce(
    (sum, w) => sum + BigInt(w.amountLovelace),
    BigInt(0),
  );
}
export function ProposalContext({
  action,
  epoch,
  entries,
  listed,
  pinned,
  rows,
  onRow,
}: {
  action: string;
  epoch?: number;
  entries: readonly BallotEntry[];
  /** Every live action on the voter's list. */
  listed: readonly ListedAction[];
  /** Whether the vote bar stays in view, however long the card is. */
  pinned: boolean;
  rows: CastRows;
  onRow: (row: keyof CastRows, open: boolean) => void;
}) {
  const t = useTranslations('votingCenter');
  const format = useFormatter();
  const card = useTranslations('votingCenter.castCard');
  const query = useQuery(actionDetail(action));
  const record = query.data?.kind === 'ok' ? query.data.data : null;
  const entity = record?.identity.entity;
  const amount = requested(record?.treasury ?? null);
  const others = entity
    ? entries.filter((e) => e.inBallot && e.action !== action)
    : [];
  const matches = useQueries({
    queries: others.map((e) => actionDetail(e.action, true)),
  });
  const related = matches.flatMap(({ data }, i) =>
    data?.kind === 'ok' && data.data.identity.entity?.slug === entity?.slug
      ? [
          {
            record: data.data,
            choice: others[i].choice,
            amount: requested(data.data.treasury),
          },
        ]
      : [],
  );
  const treasury = useQuery({
    queryKey: ['analytics', 'treasury-limit-for-ballot'],
    queryFn: ({ signal }) => getTreasuryAnalytics(null, signal),
    enabled: amount !== null || related.some((r) => r.amount !== null),
    retry: false,
    staleTime: 60000,
  });
  const limit = treasury.data?.netChangeLimit?.data;
  const currentLimit =
    treasury.isError ||
    treasury.data?.netChangeLimit?.status === 'unavailable' ||
    limit?.inForce !== true ||
    !Number.isSafeInteger(limit.firstEpoch) ||
    !Number.isSafeInteger(limit.lastEpoch) ||
    !/^\d+$/.test(limit.amount) ||
    !Number.isFinite(Number(limit.amount)) ||
    epoch === undefined ||
    epoch < limit.firstEpoch ||
    epoch > limit.lastEpoch ||
    !(Number(limit.amount) > 0)
      ? null
      : BigInt(limit.amount);
  const share = (n: bigint) =>
    currentLimit
      ? card('share', {
          share: format.number(Number(n) / Number(currentLimit), {
            style: 'percent',
            maximumSignificantDigits: 4,
          }),
        })
      : null;
  const money = (n: bigint) => (
    <>
      <Money lovelace={n} context="plain" />
      {currentLimit && <> · {share(n)}</>}
    </>
  );
  const combined =
    amount !== null &&
    matches.every((m) => m.isSuccess && m.data.kind === 'ok') &&
    related.every((r) => r.amount !== null)
      ? related.reduce((sum, r) => sum + (r.amount ?? BigInt(0)), amount)
      : null;
  const anchor = record?.anchor;
  const verifiedSections =
    anchor?.state === 'match'
      ? (['abstract', 'motivation', 'rationale'] as const).flatMap((field) => {
          const source = anchor[field];
          return source?.trim() ? [{ field, source }] : [];
        })
      : [];
  return (
    <>
      {entity && (
        <div className="cast-by">
          {card('proposedBy')}
          <Link
            href={entityPath(entity.slug)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span aria-hidden className="cast-avatar">
              {entity.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((word) => Array.from(word)[0])
                .join('')
                .toUpperCase()}
            </span>
            {entity.name}
            <CastIcon name="external" width={15} />
          </Link>
        </div>
      )}
      {entity && linksCatalyst(entity) && (
        <CatalystProposalsPanel
          slug={entity.slug}
          name={entity.name}
          variant="rail"
        />
      )}
      {(amount !== null || related.length > 0) && (
        <div className="cast-funds">
          {amount !== null && (
            <>
              <div className="cast-pair">
                <span className="cast-amount">
                  <Money lovelace={amount} context="plain" />{' '}
                  {card('requested')}
                </span>
                <b>{share(amount)}</b>
              </div>
              {currentLimit !== null && (
                <div className="cast-limit">
                  {card.rich(
                    'limit',
                    moneyValues({
                      amount: { lovelace: currentLimit, context: 'plain' },
                    }),
                  )}
                </div>
              )}
            </>
          )}
          {entity && related.length > 0 && (
            <div className="cast-related">
              <b>{card('related', { name: entity.name })}</b>
              {related.map((r) => (
                <div key={r.record.id} className="cast-pair">
                  <details>
                    <summary>{r.record.title ?? t('review.untitled')}</summary>
                    {r.record.anchor.state === 'match' &&
                      r.record.anchor.abstract && (
                        <div lang="und" translate="no">
                          <UserMarkdown source={r.record.anchor.abstract} />
                        </div>
                      )}
                    <Link
                      target="_blank"
                      rel="noopener noreferrer"
                      href={`${governanceActionPath}/${r.record.id}`}
                    >
                      {r.record.title ?? t('review.untitled')} ↗
                    </Link>
                  </details>
                  <span>
                    {t(`choice.${r.choice}`)}
                    {r.amount !== null && (
                      <>
                        {' '}
                        · <b>{money(r.amount)}</b>
                      </>
                    )}
                  </span>
                </div>
              ))}
              {combined !== null && (
                <strong className="cast-pair cast-total">
                  <span>{card('combined')}</span>
                  <span>{money(combined)}</span>
                </strong>
              )}
            </div>
          )}
        </div>
      )}
      <div className="cast-rows">
        <CastRow
          title={t('asks')}
          open={rows.asks ?? false}
          onOpen={(open) => onRow('asks', open)}
        >
          <div className="gap-space-3 p-space-2 flex min-w-0 flex-col wrap-anywhere">
            {query.isPending
              ? t('loading')
              : verifiedSections.length
                ? verifiedSections.map(({ field, source }) => (
                    <div
                      key={field}
                      className="min-w-0"
                      lang="und"
                      translate="no"
                    >
                      <UserMarkdown source={source} />
                    </div>
                  ))
                : t('unverifiedAsk')}
          </div>
        </CastRow>
        <WhoIsAsking
          action={action}
          query={query}
          listed={listed}
          pinned={pinned}
          open={rows.who}
          onOpen={(open) => onRow('who', open)}
        />
      </div>
    </>
  );
}
