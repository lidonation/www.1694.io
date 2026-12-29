'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { drepLinkPath } from '@/lib/profileTabs';
import {
  displayHandleQuery,
  isExplicitHandleQuery,
  resolveHandleParam,
} from '@/lib/handleSearch';
import { drepListName } from '@/lib/drepListIdentity';
import { parseDisplayHandle, ADAHandleChip } from '../ui/ADAHandleChip';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { LoadingPlaceholder, Skeleton } from '../ui/LoadingPlaceholder';
import { StableHandleSlot } from '../molecules/StableHandleSlot';
import DirectoryDRepId from '../molecules/DirectoryDRepId';
import {
  getHandleResolution,
  type HandleResolution,
} from '@/services/requests/getHandleResolution';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { directoryProfileLink } from '@/lib/directoryReturn';
import { cx, focusRing } from '../ui/classes';

type ResolutionState =
  | { status: 'idle' }
  | { status: 'loading'; query: string }
  | { status: 'found'; query: string; resolution: HandleResolution }
  | { status: 'missing'; query: string }
  | { status: 'unavailable'; query: string };

function VoterAddressLink({ address }: { address: string }) {
  const voters = useTranslations('delegators');
  return (
    <Link
      href={`/voters/${encodeURIComponent(address)}`}
      prefetch={false}
      className={cx('type-mono rounded-small hover:underline', focusRing)}
    >
      <span dir="ltr">{address}</span>
      <span className="sr-only"> ({voters('voterPage')})</span>
    </Link>
  );
}

function FoundCard({
  query,
  resolution,
}: {
  query: string;
  resolution: HandleResolution;
}) {
  const t = useTranslations('directory.handleSearch');
  const display = displayHandleQuery(query);
  const chip = parseDisplayHandle(resolution.handle);
  const isDrep =
    resolution.kind === 'drep' && typeof resolution.drepId === 'string';
  const { dRep, isDRepLoading } = useGetSingleDRepQuery(
    isDrep ? resolution.drepId : undefined,
  );
  const name = drepListName(dRep?.drep_name);

  if (isDrep) {
    return (
      <section
        aria-live="polite"
        aria-label={t('resultLabel', { handle: display })}
        className="border-border-subtle bg-surface-raised p-space-5 rounded-medium border"
      >
        <h3 className="type-title-sm">{t('drepTitle', { handle: display })}</h3>
        <p className="type-body-small text-text-secondary mt-space-1">
          {t('drepBody')}
        </p>
        {isDRepLoading ? (
          <div className="mt-space-3">
            <LoadingPlaceholder label={t('resolving')}>
              <Skeleton className="h-[26px] w-64 max-w-full" />
            </LoadingPlaceholder>
          </div>
        ) : (
          <div className="mt-space-3 gap-space-2 flex min-w-0 flex-col">
            <div className="type-body-strong gap-space-2 flex min-w-0 items-center">
              {name ? (
                <Link
                  href={drepLinkPath(resolution.drepId!)}
                  prefetch={false}
                  {...directoryProfileLink(resolution.drepId!)}
                  className={cx('min-w-0 truncate hover:underline', focusRing)}
                >
                  {name}
                </Link>
              ) : (
                chip && <ADAHandleChip handle={chip} size="label" />
              )}
              {name && chip && <ADAHandleChip handle={chip} size="label" />}
            </div>
            <DirectoryDRepId id={resolution.drepId!} name={name} />
            <div>
              <Button href={drepLinkPath(resolution.drepId!)} variant="primary">
                {t('openProfile')}
              </Button>
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-live="polite"
      aria-label={t('resultLabel', { handle: display })}
      className="border-border-subtle bg-surface-raised p-space-5 rounded-medium border"
    >
      <h3 className="type-title-sm">
        {t('addressTitle', { handle: display })}
      </h3>
      <p className="type-body-small text-text-secondary mt-space-1">
        {t('addressBody')}
      </p>
      {resolution.holderType === 'script' && (
        <div className="mt-space-3">
          <Alert kind="warning" title={t('scriptTitle')}>
            {t('scriptBody', { handle: display })}
          </Alert>
        </div>
      )}
      <div className="mt-space-3 gap-space-2 flex min-w-0 flex-col">
        <div className="gap-space-2 flex min-w-0 items-center">
          {chip && <StableHandleSlot handle={chip} compact />}
          <VoterAddressLink address={resolution.holder} />
        </div>
        <div>
          <Button href={`/voters/${encodeURIComponent(resolution.holder)}`}>
            {t('openVoter')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Explicit `$handle` result card above the DRep table. The card renders only
 * after Enter or blur resolves the query; ordinary text search never mounts
 * it. The table below keeps its own loading and empty states unchanged. */
export function HandleSearchResult({ query }: { query: string }) {
  // Ordinary text is never looked up. The key below remounts the lookup for
  // each explicit query, so a late answer can never flash for another query.
  if (!isExplicitHandleQuery(query)) return null;
  return <HandleLookup key={query.trim()} query={query} />;
}

function HandleLookup({ query }: { query: string }) {
  const t = useTranslations('directory.handleSearch');
  const listT = useTranslations('directory.list');
  const param = resolveHandleParam(query);
  // react-query owns the fetch lifecycle: one lookup per query and retry,
  // with stale answers discarded by the keyed remount above, not by flags.
  const [retry, setRetry] = useState(0);
  const lookup = useQuery({
    queryKey: ['handle-resolve', param, retry],
    queryFn: ({ signal }) => getHandleResolution(param, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const statusOf = (
    error: unknown,
  ): Extract<ResolutionState, { status: 'missing' | 'unavailable' }> => ({
    status:
      (error as { response?: { status?: number } })?.response?.status === 404
        ? 'missing'
        : 'unavailable',
    query,
  });
  const state: ResolutionState = lookup.isPending
    ? { status: 'loading', query }
    : lookup.isSuccess
      ? { status: 'found', query, resolution: lookup.data }
      : statusOf(lookup.error);

  if (state.status === 'loading') {
    return (
      <LoadingPlaceholder
        label={t('resolving', { handle: displayHandleQuery(state.query) })}
      >
        <Skeleton className="h-[120px]" />
      </LoadingPlaceholder>
    );
  }

  if (state.status === 'found') {
    return <FoundCard query={state.query} resolution={state.resolution} />;
  }

  if (state.status === 'missing') {
    return (
      <div role="status">
        <Alert kind="warning" title={t('missingTitle')}>
          {t('missingBody', { handle: displayHandleQuery(state.query) })}
        </Alert>
      </div>
    );
  }

  return (
    <div className="gap-space-3 flex min-w-0 flex-col">
      <div role="alert">
        <Alert kind="danger" title={t('unavailableTitle')}>
          {t('unavailableBody')}
        </Alert>
      </div>
      <div>
        <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>
          {listT('tryAgain')}
        </Button>
      </div>
    </div>
  );
}
