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
  darkLogoUrl,
  size = 'large',
}: {
  name: string;
  logoUrl?: string | null;
  /** Shown instead of logoUrl under the dark theme, swapped by CSS so server and client render the same markup. */
  darkLogoUrl?: string | null;
  size?: keyof typeof sizes;
}) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const frame = cx(
    'rounded-medium shrink-0 items-center justify-center overflow-hidden',
    sizes[size],
  );
  const logoKey = [logoUrl, darkLogoUrl].filter(Boolean).join(' ');
  const logo = (src: string, theme?: 'light' | 'dark') => (
    // eslint-disable-next-line @next/next/no-img-element -- Entity logos come from the entity's own hosts, which the image optimizer does not allow.
    <img
      key={src}
      src={src}
      alt=""
      onError={() => setFailedLogo(logoKey)}
      data-entity-tile="logo"
      data-logo-theme={theme}
      className={cx(
        frame,
        'bg-surface-raised border-border-subtle border object-contain',
        theme === 'dark'
          ? 'hidden [[data-theme=dark]_&]:inline-flex'
          : 'inline-flex',
        theme === 'light' && '[[data-theme=dark]_&]:hidden',
      )}
    />
  );
  if (logoUrl && logoKey !== failedLogo)
    return darkLogoUrl && darkLogoUrl !== logoUrl ? (
      <>
        {logo(logoUrl, 'light')}
        {logo(darkLogoUrl, 'dark')}
      </>
    ) : (
      logo(logoUrl)
    );
  return (
    <span
      aria-hidden="true"
      data-entity-tile="initials"
      translate="no"
      className={cx(frame, 'bg-border-subtle text-text-primary inline-flex')}
    >
      {entityInitials(name)}
    </span>
  );
}
