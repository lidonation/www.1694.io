import designTokens from './generated/design-tokens';

/**
 * Colours, spacing, radii and fonts for the OG images, read from the site's
 * own token source (`docs/specs/ui-ux/assets/tokens.json`, synced in at
 * build time). OG images use the dark theme, as drawn in Penpot (#790).
 */
type ColorName = keyof typeof designTokens.color;

const dark = (name: ColorName) =>
  designTokens.color[name].$extensions['io.1694.mode'].dark.toUpperCase();

const px = (value: string) => Number.parseFloat(value);

export const ogColor = {
  page: dark('surface-page'),
  raised: dark('surface-raised'),
  sunken: dark('surface-sunken'),
  border: dark('border-subtle'),
  control: dark('border-control'),
  text: dark('text-primary'),
  muted: dark('text-secondary'),
  primary: dark('action-primary'),
  accent: dark('accent'),
  success: dark('status-success'),
  successBg: dark('status-success-bg'),
  warning: dark('status-warning'),
  warningBg: dark('status-warning-bg'),
  danger: dark('status-danger'),
  dangerBg: dark('status-danger-bg'),
  info: dark('status-info'),
  infoBg: dark('status-info-bg'),
} as const;

/** The site's categorical data series, in order: one colour per split segment. */
export const ogSeries = [
  dark('data-1'),
  dark('data-2'),
  dark('data-3'),
  dark('data-4'),
  dark('data-5'),
] as const;

/** The site spacing scale (`space.1`…`space.9`) in pixels. */
export const ogSpace = Object.fromEntries(
  Object.entries(designTokens.space).map(([step, token]) => [
    step,
    px(token.$value),
  ]),
) as Record<keyof typeof designTokens.space, number>;

export const ogRadius = {
  small: px(designTokens.radius.small.$value),
  medium: px(designTokens.radius.medium.$value),
  pill: px(designTokens.radius.pill.$value),
};

/**
 * Embedded font names (queue-backend/assets/og-fonts). Noto Sans carries only
 * the ₳ glyph, which Source Sans 3 lacks; satori falls back to it per glyph.
 */
export const ogFont = { sans: 'Source Sans 3', ada: 'Noto Sans' } as const;

/** 1200×630, the Open Graph and large Twitter card size. */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
/** Frame padding and the inner width every full-width piece spans. */
export const OG_PADDING = ogSpace['8'];
export const OG_INNER_WIDTH = OG_WIDTH - OG_PADDING * 2;
