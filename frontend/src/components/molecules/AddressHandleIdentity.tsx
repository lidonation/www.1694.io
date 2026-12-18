'use client';

import type { ReactNode } from 'react';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { parseDisplayHandle } from '../ui/ADAHandleChip';
import { StableHandleSlot } from './StableHandleSlot';
import { cx } from '../ui/classes';

type Props = {
  /** Canonical stake address or CIP-129 ID that the handle must resolve for. */
  address: string | null | undefined;
  pageKey?: string | number;
  className?: string;
  /** The surface's own address/ID and copy control. It always stays visible. */
  children: ReactNode;
};

/**
 * Passive ADA Handle enrichment for a non-voting role (delegator, treasury
 * recipient, deposit return, linked wallet): the chip sits before the address.
 * The slot is reserved from the first render (spec 16, stable height), so a
 * handle arriving, failing or being hidden never moves the address or Copy.
 * A chip never proves identity, so it is display only and never replaces the
 * address or its copy value. Never use inside signing, proof or review flows.
 */
export function AddressHandleIdentity({
  address,
  pageKey,
  className,
  children,
}: Props) {
  const { ref, result } = useVisibleAdaHandle(address, { pageKey });
  const handle = parseDisplayHandle(result?.handle);
  return (
    <div
      ref={ref}
      data-address-handle={handle ? 'found' : 'none'}
      className={cx(
        'gap-space-2 flex max-w-full min-w-0 items-center',
        className,
      )}
    >
      <StableHandleSlot handle={handle} compact />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
