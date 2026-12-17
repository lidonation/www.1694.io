'use client';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslations, useFormatter } from 'next-intl';
import { Link } from '@/navigation';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { entityPath } from '@/lib/entityRoutes';
import { useAdaFormatter } from '@/components/formatting/Values';
import { lovelaceAsAda } from '@/lib/votingCenter';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { getTreasuryAnalytics } from '@/services/requests/getTreasuryAnalytics';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import type { ActionCards } from '@/services/requests/governanceActionCards.contract';
import { Button } from '@/components/ui/Button';

function requested(t: ActionCards['treasury']) {
  if (t?.withdrawalsAvailability !== 'measured' || !t.withdrawals.length)
    return null;
  return t.withdrawals.reduce(
    (sum, w) => sum + BigInt(w.amountLovelace),
    BigInt(0),
  );
}
// Keep background comparisons from occupying every connection on large ballots.
const waiting: Array<() => void> = [];
let available = 4;
async function compare(action: string, signal: AbortSignal) {
  if (available > 0) available--;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    signal.throwIfAborted();
    return await getGovernanceActionDetail(action, signal);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else available++;
  }
}
function detail(action: string, background = false) {
  return {
    queryKey: [
      'governance-action-detail',
      canonicalGovernanceActionId(action) ?? action,
    ],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      background
        ? compare(action, signal)
        : getGovernanceActionDetail(action, signal),
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 60000,
  };
}
export function ProposalContext({
  action,
  epoch,
  entries,
  expanded,
  onExpand,
  children,
}: {
  children?: React.ReactNode;
  action: string;
  epoch?: number;
  entries: readonly BallotEntry[];
  expanded: boolean;
  onExpand: (v: boolean) => void;
}) {
  const t = useTranslations('votingCenter');
  const format = useFormatter();
  const ada = useAdaFormatter();
  const query = useQuery(detail(action));
  const record = query.data?.kind === 'ok' ? query.data.data : null;
  const entity = record?.identity.entity;
  const amount = requested(record?.treasury ?? null);
  const others = entity
    ? entries.filter((e) => e.inBallot && e.action !== action)
    : [];
  const matches = useQueries({
    queries: others.map((e) => detail(e.action, true)),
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
  const money = (n: bigint) => {
    const value = ada(lovelaceAsAda(n.toString()), 'headline');
    if (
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
    )
      return value;
    return `${value} · ${t('limitShare', { share: format.number(Number(n) / Number(limit.amount), { style: 'percent', maximumSignificantDigits: 4 }) })}`;
  };
  const anchor = record?.anchor;
  const verifiedText =
    anchor?.state === 'match'
      ? [anchor.abstract, anchor.motivation, anchor.rationale]
          .filter(Boolean)
          .join('\n\n')
      : '';
  return (
    <>
      {entity && (
        <Link
          className="text-text-link underline"
          href={entityPath(entity.slug)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {entity.name} ↗
        </Link>
      )}
      {amount !== null && (
        <strong className="type-title-sm">
          {t('requestAmount', { amount: money(amount) })}
        </strong>
      )}
      {related.length > 0 && (
        <div className="rounded-medium bg-surface-sunken flex flex-col gap-2 p-4">
          <strong>{t('sameEntity')}</strong>
          {related.map((r) => (
            <div
              key={r.record.id}
              className="flex flex-wrap justify-between gap-2"
            >
              <Link
                className="text-text-link underline"
                target="_blank"
                rel="noopener noreferrer"
                href={`${governanceActionPath}/${r.record.id}`}
              >
                {r.record.title ?? t('review.untitled')} ↗
              </Link>
              <span>
                {t(`choice.${r.choice}`)} {r.amount !== null && money(r.amount)}
              </span>
            </div>
          ))}
          {amount !== null &&
            matches.every((m) => m.isSuccess && m.data.kind === 'ok') &&
            related.every((r) => r.amount !== null) && (
              <strong>
                {t('combinedRequests', {
                  amount: money(
                    related.reduce(
                      (n, r) => n + (r.amount ?? BigInt(0)),
                      amount,
                    ),
                  ),
                })}
              </strong>
            )}
        </div>
      )}
      {children}
      <div>
        <Button
          fullWidth
          variant="secondary"
          aria-expanded={expanded}
          onClick={() => onExpand(!expanded)}
        >
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
          {t('asks')}
        </Button>
        {expanded && (
          <div className="flex flex-col gap-3 p-2 wrap-anywhere whitespace-pre-wrap">
            {query.isPending
              ? t('loading')
              : verifiedText || t('unverifiedAsk')}
          </div>
        )}
      </div>
    </>
  );
}
