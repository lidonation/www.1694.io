import type { ReactNode } from 'react';
import Link from 'next/link';
import { drepListName } from '@/lib/drepListIdentity';
import { ADAHandleChip, parseDisplayHandle } from '../ui/ADAHandleChip';

export type HandleDisplayResolution =
  | { status: 'found'; handle: string }
  | { status: 'hidden' | 'pending' | 'not_found' | 'unavailable' };

type IdentityProps = {
  resolution?: HandleDisplayResolution;
  // Use the surface's existing address/ID and copy controls in this slot.
  identifier: ReactNode;
};

type DRepHandleIdentityProps = IdentityProps & {
  name?: string | null;
  nameHref?: string;
  fallback: string;
};

const identityLine = 'flex min-h-[26px] min-w-0 items-center gap-space-2';

function resolvedHandle(resolution?: HandleDisplayResolution) {
  return resolution?.status === 'found'
    ? parseDisplayHandle(resolution.handle)
    : null;
}

export function DRepHandleIdentity({
  name,
  nameHref,
  fallback,
  resolution,
  identifier,
}: DRepHandleIdentityProps) {
  const publishedName = drepListName(name);
  const handle = resolvedHandle(resolution);

  return (
    <div className="min-w-0">
      <div className={identityLine}>
        {publishedName &&
          (nameHref ? (
            <Link href={nameHref} className="min-w-0 truncate hover:underline">
              {publishedName}
            </Link>
          ) : (
            <span className="min-w-0 truncate">{publishedName}</span>
          ))}
        {handle && <ADAHandleChip handle={handle} size="label" />}
        {!publishedName && !handle && (
          <span className="text-text-secondary min-w-0 truncate">
            {fallback}
          </span>
        )}
      </div>
      {identifier}
    </div>
  );
}

export function StakeHandleIdentity({ resolution, identifier }: IdentityProps) {
  const handle = resolvedHandle(resolution);

  return (
    <div className={identityLine}>
      {handle && <ADAHandleChip handle={handle} />}
      <div className="shrink-0">{identifier}</div>
    </div>
  );
}
