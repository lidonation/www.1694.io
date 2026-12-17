import type { CSSProperties } from 'react';
import { logoArtwork } from './logo.artwork';
import type { LogoProps } from './logo.types';

export type { LogoProps, LogoVariant } from './logo.types';

const minimums = { wordmark: 24, stacked: 48, symbol: 24 } as const;
const defaults = { wordmark: 32, stacked: 64, symbol: 48 } as const;
// The wordmark and stacked artwork paint with these tokens, so pointing them
// all at white gives the approved one-colour white master.
const white = {
  '--text-primary': '#FFFFFF',
  '--action-primary': '#FFFFFF',
  '--accent': '#FFFFFF',
} as CSSProperties;

export function Logo({ variant = 'wordmark', size, theme, tone }: LogoProps) {
  const height = Math.max(
    minimums[variant],
    size !== undefined && Number.isFinite(size) ? size : defaults[variant],
  );
  const artwork =
    logoArtwork[variant === 'symbol' && height < 48 ? 'smallSymbol' : variant];

  return (
    <span
      data-theme={theme}
      className="inline-flex shrink-0 leading-none"
      style={{
        ...(tone === 'white' && variant !== 'symbol' ? white : undefined),
        padding: height * artwork.clearSpace,
      }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${artwork.width} ${artwork.height}`}
        width={(height * artwork.width) / artwork.height}
        height={height}
        role="img"
        aria-label="1694.io"
        focusable="false"
        className="shrink-0"
      >
        <title>1694.io</title>
        {artwork.content}
      </svg>
    </span>
  );
}
