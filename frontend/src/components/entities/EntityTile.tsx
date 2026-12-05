'use client';

import { useState } from 'react';
import { cx } from '@/components/ui/classes';

const sizes = {
  small: 'size-8 type-caption-strong',
  large: 'size-12 type-label',
};

export function entityInitials(name: string) {
  const words = name
    .normalize('NFC')
    .split(/[\s\-–—_/·.,&+]+/u)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  const letters =
    words.length > 1
      ? [words[0], words[1]].map((word) => Array.from(word)[0])
      : Array.from(words[0] ?? '').slice(0, 2);
  return letters.join('').toLocaleUpperCase();
}

/** The logo where 1694.io may show it, otherwise the entity's initials. */
export function EntityTile({
  name,
  logoUrl,
  size = 'large',
}: {
  name: string;
  logoUrl?: string | null;
  size?: keyof typeof sizes;
}) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const frame = cx(
    'rounded-medium inline-flex shrink-0 items-center justify-center overflow-hidden',
    sizes[size],
  );
  if (logoUrl && logoUrl !== failedLogo)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Entity logos come from the entity's own hosts, which the image optimizer does not allow.
      <img
        src={logoUrl}
        alt=""
        onError={() => setFailedLogo(logoUrl)}
        data-entity-tile="logo"
        className={cx(
          frame,
          'bg-surface-raised border-border-subtle border object-contain',
        )}
      />
    );
  return (
    <span
      aria-hidden="true"
      data-entity-tile="initials"
      translate="no"
      className={cx(frame, 'bg-border-subtle text-text-primary')}
    >
      {entityInitials(name)}
    </span>
  );
}
