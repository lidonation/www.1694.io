'use client';

import type { ReactNode } from 'react';
import DirectoryDRepId from '@/components/molecules/DirectoryDRepId';
import {
  ADAHandleChip,
  parseDisplayHandle,
} from '@/components/ui/ADAHandleChip';
import { Link } from '@/components/ui/Link';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { drepLinkPath } from '@/lib/profileTabs';
import { cx } from '@/components/ui/classes';

function HandleSlot({
  handle,
  stake = false,
  className,
}: {
  handle: ReturnType<typeof parseDisplayHandle>;
  stake?: boolean;
  className?: string;
}) {
  return (
    <span
      data-activity-handle-slot=""
      className={cx(
        'flex min-w-0 items-center [contain:inline-size]',
        stake ? 'h-5' : 'h-[26px]',
        className,
      )}
    >
      {handle ? (
        <ADAHandleChip handle={handle} size={stake ? 'inline' : 'label'} />
      ) : (
        <span aria-hidden="true" className="rounded-pill invisible size-full" />
      )}
    </span>
  );
}

export function ActivityDRepIdentity({
  id,
  name,
  fallback,
  linkLabel,
  rowKey,
}: {
  id: string;
  name?: string | null;
  fallback: string;
  linkLabel?: string;
  rowKey: string;
}) {
  const { ref, result } = useVisibleAdaHandle(id, { pageKey: rowKey });
  const handle = parseDisplayHandle(result?.handle);
  const unnamed = !name?.trim();
  return (
    <div ref={ref} className="min-w-0">
      <div className="gap-x-space-2 grid h-[26px] min-w-0 grid-cols-[minmax(0,max-content)_minmax(0,12rem)] items-center">
        {unnamed ? (
          <div className="col-span-2 grid min-w-0 [contain:inline-size]">
            <HandleSlot
              handle={handle}
              className="col-start-1 row-start-1 max-w-48"
            />
            {!handle && (
              <span className="text-text-secondary col-start-1 row-start-1 self-center truncate">
                {fallback}
              </span>
            )}
          </div>
        ) : (
          <>
            <Link href={drepLinkPath(id)} aria-label={linkLabel}>
              <span className="truncate" translate="no" lang="">
                {name?.trim()}
              </span>
            </Link>
            <HandleSlot handle={handle} />
          </>
        )}
      </div>
      {unnamed && (
        <Link
          href={drepLinkPath(id)}
          aria-label={linkLabel || `${shortenDRepId(id)} (${id})`}
        >
          <span dir="ltr" className="truncate font-mono">
            {shortenDRepId(id)}
          </span>
        </Link>
      )}
      <DirectoryDRepId id={id} name={name} />
    </div>
  );
}

export function ActivityStakeIdentity({
  address,
  rowKey,
  children,
}: {
  address: string;
  rowKey: string;
  children?: ReactNode;
}) {
  const { ref, result } = useVisibleAdaHandle(address, { pageKey: rowKey });
  const handle = parseDisplayHandle(result?.handle);
  // The chip sits right beside the ID; the row keeps its height either way.
  return (
    <div
      ref={ref}
      data-stake-handle={handle ? 'found' : 'none'}
      className="gap-x-space-2 flex min-h-5 min-w-0 items-center"
    >
      {handle && (
        <span className="flex h-5 max-w-[min(11rem,45%)] min-w-0 shrink items-center">
          <ADAHandleChip handle={handle} size="inline" />
        </span>
      )}
      <div className="min-w-0">
        {children}
        <DirectoryDRepId id={address} kind="stake" />
      </div>
    </div>
  );
}
