export type LogoVariant = 'wordmark' | 'stacked' | 'symbol';

export interface LogoProps {
  variant?: LogoVariant;
  // Artwork height in pixels, excluding the mandatory clear space.
  size?: number;
  // Omit to inherit the surrounding theme.
  theme?: 'light' | 'dark';
  // One-colour white version (brand master `*-white.svg`) for the wordmark
  // and stacked forms; omit for the full-colour artwork.
  tone?: 'white';
}
