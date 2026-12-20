'use client';

import type { ReactNode } from 'react';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { ADAHandleChip, parseDisplayHandle } from '../ui/ADAHandleChip';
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
 * The chip sits right beside the address; the row keeps the chip's height
 * from the first render (spec 16, stable height) whether or not one arrives.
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
        'gap-space-2 flex min-h-5 max-w-full min-w-0 items-center',
        className,
      )}
    >
      {handle && (
        <span className="flex h-5 max-w-[min(9rem,45%)] min-w-0 shrink items-center">
          <ADAHandleChip handle={handle} />
        </span>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
