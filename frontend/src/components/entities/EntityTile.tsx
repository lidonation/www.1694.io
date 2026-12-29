'use client';

import { useState } from 'react';
import { cx } from '@/components/ui/classes';

const sizes = {
  chip: 'size-6 type-caption-strong',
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
  plate = 'light',
  size = 'large',
}: {
  name: string;
  logoUrl?: string | null;
  /** The logo drawn for the dark theme, where the entity has one. */
  darkLogoUrl?: string | null;
  /** A white logo needs a dark plate behind it, whatever the page theme. */
  plate?: 'dark' | 'light';
  size?: keyof typeof sizes;
}) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const box = cx('rounded-medium shrink-0 overflow-hidden', sizes[size]);
  const frame = cx('inline-flex items-center justify-center', box);
  const logos = `${logoUrl ?? ''} ${darkLogoUrl ?? ''}`;
  const logo = (src: string, theme?: 'light' | 'dark') => (
    // eslint-disable-next-line @next/next/no-img-element -- Entity logos come from the entity's own hosts, which the image optimizer does not allow.
    <img
      key={src}
      src={src}
      alt=""
      onError={() => setFailedLogo(logos)}
      data-entity-tile="logo"
      data-logo-theme={theme}
      className={cx(
        theme === 'dark'
          ? cx(box, 'hidden [[data-theme=dark]_&]:inline-flex')
          : frame,
        'bg-surface-raised border-border-subtle border object-contain',
        theme === 'light' && '[[data-theme=dark]_&]:hidden',
      )}
    />
  );
  if (
    logoUrl &&
    logos !== failedLogo &&
    plate === 'dark' &&
    (!darkLogoUrl || darkLogoUrl === logoUrl)
  )
    return (
      <span data-theme="dark" data-logo-plate="dark" className="contents">
        {logo(logoUrl)}
      </span>
    );
  if (logoUrl && logos !== failedLogo)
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
      className={cx(frame, 'bg-border-subtle text-text-primary')}
    >
      {entityInitials(name)}
    </span>
  );
}
