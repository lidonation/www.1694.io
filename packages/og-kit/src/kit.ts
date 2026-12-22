import {
  countValue,
  tallyPercent,
  thresholdGeometry,
  thresholdPercent,
  wholePercent,
} from './format';
import wordmarkSvg from './generated/wordmark-dark';
import { h, img, type OgElement, type OgNode } from './node';
import {
  OG_HEIGHT,
  OG_INNER_WIDTH,
  OG_PADDING,
  OG_WIDTH,
  ogColor,
  ogFont,
  ogRadius,
  ogSeries,
  ogSpace,
} from './tokens';

/**
 * The Rich OG component kit (#803), built to the Penpot boards under
 * "Rich OG kit" (#790). Object images are composed from these pieces only; a
 * new visual piece is added here, with a fixture, before any type uses it.
 * Everything is flexbox and inline styles, the subset satori renders.
 */

const text = (
  size: number,
  weight: 400 | 600 | 700,
  color: string,
  extra: Record<string, string | number> = {},
) => ({
  display: 'flex',
  fontFamily: ogFont.sans,
  fontSize: size,
  fontWeight: weight,
  color,
  ...extra,
});

/** First letters of the first two words, for the avatar fallback. */
export function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const letters =
    words.length >= 2
      ? [words[0], words[1]].map((word) => [...word][0])
      : [...(words[0] ?? '')].slice(0, 2);
  return letters.join('').toUpperCase() || '?';
}

/** Chinese, Japanese and Korean characters, drawn about twice as wide as Latin ones. */
const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]/u;
/** Whether text holds a Chinese, Japanese or Korean character. */
export const hasWideText = (value: string) => WIDE.test(value);
const charWidth = (char: string) => (WIDE.test(char) ? 2 : 1);

/**
 * Cut text at a word boundary so it fits `max` characters, ending with an
 * ellipsis; a wide character counts as two. A backstop for satori's line
 * clamp, which cannot see a 2,000 character title before it lays it out.
 */
export function truncate(value: string, max: number) {
  const clean = value.replace(/\s+/g, ' ').trim();
  const chars = [...clean];
  let width = 0;
  // How many characters fit beside the ellipsis.
  let fits = 0;
  for (const char of chars) {
    width += charWidth(char);
    if (width <= max - 1) fits += 1;
  }
  if (width <= max) return clean;
  const cut = chars.slice(0, fits).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:·-]+$/u, '')}…`;
}

const wordmarkUri = `data:image/svg+xml;base64,${Buffer.from(wordmarkSvg).toString('base64')}`;
/** Wordmark at the Penpot brand mark height, keeping the SVG's aspect ratio. */
const WORDMARK_HEIGHT = 44;
const WORDMARK_WIDTH = Math.round((WORDMARK_HEIGHT * 520.84) / 171.546);

/** 1694.io wordmark with its accent rule, and the section label on the right. */
export function brandHeader(section: string): OgElement {
  return h(
    'div',
    {
      display: 'flex',
      flexShrink: 0,
      width: OG_INNER_WIDTH,
      height: WORDMARK_HEIGHT,
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    img(wordmarkUri, WORDMARK_WIDTH, WORDMARK_HEIGHT),
    h('div', text(24, 600, ogColor.muted), truncate(section, 40)),
  );
}

/** Headline clamped to two lines, with an optional one-line kicker below. */
export function title(value: string, subtitle?: string | null): OgElement {
  return h(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      // Fills its row (full width alone, the rest beside an avatar).
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 0,
      maxWidth: OG_INNER_WIDTH,
    },
    h(
      'div',
      {
        ...text(52, 700, ogColor.text, { lineHeight: 1.15 }),
        display: 'block',
        lineClamp: 2,
        overflow: 'hidden',
        maxHeight: 120,
      },
      truncate(value, 140),
    ),
    subtitle
      ? h(
          'div',
          text(28, 400, ogColor.muted, { marginTop: ogSpace['2'] }),
          truncate(subtitle, 70),
        )
      : null,
  );
}

export type OgTone = 'info' | 'ok' | 'warn' | 'bad';

const tones: Record<OgTone, { fg: string; bg: string }> = {
  info: { fg: ogColor.info, bg: ogColor.infoBg },
  ok: { fg: ogColor.success, bg: ogColor.successBg },
  warn: { fg: ogColor.warning, bg: ogColor.warningBg },
  bad: { fg: ogColor.danger, bg: ogColor.dangerBg },
};

/** Outlined status pill: Voting open (info), Ratified (ok), Open (warn), Expired (bad). */
export function statusChip(label: string, tone: OgTone): OgElement {
  const { fg, bg } = tones[tone];
  return h(
    'div',
    {
      display: 'flex',
      alignItems: 'center',
      boxSizing: 'border-box',
      height: 40,
      padding: `0 ${ogSpace['4']}px`,
      borderRadius: ogRadius.medium,
      border: `2px solid ${fg}`,
      backgroundColor: bg,
      alignSelf: 'flex-start',
    },
    h('div', text(22, 600, fg), truncate(label, 32)),
  );
}

export type OgFigure = {
  label: string;
  /** Already formatted with the shared formatters, e.g. `adaValue(...)`. */
  value: string;
  /** Small line under the value, e.g. `last 100 actions`. */
  note?: string | null;
  /** Change since the last period, e.g. `+12 this epoch`, coloured by tone. */
  delta?: { text: string; tone: 'ok' | 'bad' | 'neutral' } | null;
};

/** Label over a large figure, with an optional delta or note line. */
export function figureSlot({ label, value, note, delta }: OgFigure): OgElement {
  const deltaColor =
    delta?.tone === 'ok'
      ? ogColor.success
      : delta?.tone === 'bad'
        ? ogColor.danger
        : ogColor.muted;
  return h(
    'div',
    { display: 'flex', flexDirection: 'column' },
    h('div', text(22, 600, ogColor.muted), truncate(label, 28)),
    h('div', text(44, 700, ogColor.text, { lineHeight: 1.2 }), value),
    delta
      ? h('div', text(22, 600, deltaColor), truncate(delta.text, 32))
      : null,
    note ? h('div', text(22, 400, ogColor.muted), truncate(note, 32)) : null,
  );
}

/** 16px rounded track with an optional fill and threshold mark, all as fractions 0–1. */
function track({
  width,
  fill,
  fillColor,
  mark,
  dashed = false,
}: {
  width: number;
  fill: number;
  fillColor: string;
  mark?: number | null;
  dashed?: boolean;
}): OgElement {
  const inner = width - 2;
  return h(
    'div',
    {
      display: 'flex',
      position: 'relative',
      boxSizing: 'border-box',
      width,
      height: 16,
      marginTop: ogSpace['3'],
      borderRadius: 8,
      border: `1px ${dashed ? 'dashed' : 'solid'} ${ogColor.border}`,
      backgroundColor: dashed ? 'transparent' : ogColor.raised,
    },
    fill > 0
      ? h('div', {
          display: 'flex',
          width: Math.max(14, Math.round(inner * fill)),
          height: 14,
          borderRadius: 7,
          backgroundColor: fillColor,
        })
      : null,
    mark === null || mark === undefined
      ? null
      : h('div', {
          display: 'flex',
          position: 'absolute',
          top: -6,
          left: Math.min(inner - 4, Math.max(0, Math.round(inner * mark) - 2)),
          width: 4,
          height: 26,
          borderRadius: 2,
          backgroundColor: ogColor.text,
        }),
  );
}

export type OgThresholdBar = {
  /** Voting body: `DReps`, `SPOs`, `Constitutional Committee`. */
  label: string;
  /** Yes share on the API's 0–100 scale; null when unknown. */
  yesPercentage: number | null;
  /** Threshold on the 0–100 scale, from `displayThreshold`; null when none. */
  threshold: number | null;
  /**
   * Whether the body is passing, decided by the caller from the tally. The
   * kit never computes pass/fail; it only colours the bar.
   */
  passing?: boolean;
  /** The body has no vote on this action: dashed empty track. */
  doesNotVote?: boolean;
  /** Replaces the share, e.g. `5 of 7 Yes` for the committee. */
  figure?: string;
  locale?: string;
  width?: number;
  labels?: { yes?: string; needs?: string; doesNotVote?: string };
};

/** One voting body's Yes share against its threshold; shared by actions, budgets and surveys. */
export function thresholdBar({
  label,
  yesPercentage,
  threshold,
  passing = false,
  doesNotVote = false,
  figure,
  locale = 'en',
  width = OG_INNER_WIDTH,
  labels = {},
}: OgThresholdBar): OgElement {
  const words = {
    yes: labels.yes ?? 'Yes',
    needs: labels.needs ?? 'needs',
    doesNotVote: labels.doesNotVote ?? 'Does not vote',
  };
  const head = h('div', text(22, 600, ogColor.muted), truncate(label, 32));
  if (doesNotVote)
    return h(
      'div',
      { display: 'flex', flexDirection: 'column', width },
      head,
      h('div', text(24, 700, ogColor.text), words.doesNotVote),
      track({ width, fill: 0, fillColor: ogColor.control, dashed: true }),
    );
  const geometry = thresholdGeometry(yesPercentage, threshold);
  const share =
    figure ??
    (yesPercentage === null
      ? '—'
      : `${tallyPercent(yesPercentage, locale)} ${words.yes}`);
  return h(
    'div',
    { display: 'flex', flexDirection: 'column', width },
    head,
    h(
      'div',
      { display: 'flex', flexDirection: 'row' },
      h('div', text(24, 700, ogColor.text), share),
      threshold === null
        ? null
        : h(
            'div',
            text(24, 400, ogColor.muted, { marginLeft: 6 }),
            `· ${words.needs} ${thresholdPercent(threshold, locale)}`,
          ),
    ),
    track({
      width,
      fill: geometry.fill,
      fillColor: passing ? ogColor.success : ogColor.control,
      mark: geometry.mark,
    }),
  );
}

export type OgTurnoutBar = {
  label: string;
  /** How many took part, and how many could have. */
  count: number;
  eligible: number;
  /** Plural noun after the counts: `DReps`, `responses`. */
  unit: string;
  /**
   * Headline in place of `count of eligible unit`, already formatted, e.g.
   * `71.8% of active stake` when the counts are stake rather than voters.
   */
  figure?: string | null;
  /** Line under the bar, already formatted, e.g. stake behind responses. */
  note?: string | null;
  locale?: string;
  width?: number;
  labels?: { of?: string };
};

/** `412 of 1,318 DReps` over a filled track, with an optional stake line. */
export function turnoutBar({
  label,
  count,
  eligible,
  unit,
  figure,
  note,
  locale = 'en',
  width = OG_INNER_WIDTH,
  labels = {},
}: OgTurnoutBar): OgElement {
  const share = eligible > 0 ? Math.min(1, Math.max(0, count / eligible)) : 0;
  return h(
    'div',
    { display: 'flex', flexDirection: 'column', width },
    h('div', text(22, 600, ogColor.muted), truncate(label, 32)),
    h(
      'div',
      text(24, 700, ogColor.text),
      figure
        ? truncate(figure, 32)
        : `${countValue(count, locale)} ${labels.of ?? 'of'} ${countValue(eligible, locale)} ${unit}`,
    ),
    track({ width, fill: share, fillColor: ogColor.primary }),
    note
      ? h(
          'div',
          text(22, 400, ogColor.muted, { marginTop: ogSpace['3'] }),
          truncate(note, 90),
        )
      : null,
  );
}

export type OgSplitSegment = {
  label: string;
  /** Share of the whole, 0–100. */
  percentage: number;
};

export type OgSplitBar = {
  label: string;
  /** Line under the label, already formatted, e.g. `412 responses`. */
  figure: string;
  /** Largest first; the kit draws at most as many as there are series colours. */
  segments: readonly OgSplitSegment[];
  locale?: string;
  width?: number;
};

/**
 * How answers split: one track cut into coloured segments, each sized by its
 * share, with a swatch legend (`Yes 58%`) underneath. Shared by surveys and
 * any other object with a categorical split.
 */
export function splitBar({
  label,
  figure,
  segments,
  locale = 'en',
  width = OG_INNER_WIDTH,
}: OgSplitBar): OgElement {
  const shown = segments.slice(0, ogSeries.length).map((segment) => ({
    ...segment,
    percentage: Math.min(100, Math.max(0, segment.percentage)),
  }));
  const inner = width - 2;
  return h(
    'div',
    { display: 'flex', flexDirection: 'column', width },
    h('div', text(22, 600, ogColor.muted), truncate(label, 32)),
    h('div', text(24, 700, ogColor.text), truncate(figure, 40)),
    h(
      'div',
      {
        display: 'flex',
        flexDirection: 'row',
        boxSizing: 'border-box',
        width,
        height: 16,
        marginTop: ogSpace['3'],
        borderRadius: 8,
        overflow: 'hidden',
        border: `1px solid ${ogColor.border}`,
        backgroundColor: ogColor.raised,
      },
      ...shown.map((segment, index) =>
        segment.percentage > 0
          ? h('div', {
              display: 'flex',
              width: Math.round((inner * segment.percentage) / 100),
              height: 14,
              backgroundColor: ogSeries[index],
            })
          : null,
      ),
    ),
    h(
      'div',
      {
        display: 'flex',
        flexDirection: 'row',
        // Four legend entries outgrow a half-width bar: wrap, never overflow.
        flexWrap: 'wrap',
        alignItems: 'center',
        width,
        marginTop: ogSpace['3'],
      },
      ...shown.map((segment, index) =>
        h(
          'div',
          {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            marginRight: ogSpace['5'],
          },
          h('div', {
            display: 'flex',
            width: 14,
            height: 14,
            marginRight: 8,
            borderRadius: 3,
            backgroundColor: ogSeries[index],
          }),
          h(
            'div',
            text(22, 400, ogColor.text),
            `${truncate(segment.label, 16)} ${wholePercent(segment.percentage, locale)}`,
          ),
        ),
      ),
    ),
  );
}

/** Image data the kit draws; never a URL satori would fetch. */
const INLINE_IMAGE = /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,/i;

/**
 * Round avatar: the image when there is one, else a fixed glyph (the voter
 * board's ₳ mark), else the name's initials.
 */
export function avatar({
  name,
  src,
  glyph,
  size = 152,
}: {
  name: string;
  /** One symbol drawn in place of initials, in the font that carries ₳. */
  glyph?: string;
  /**
   * An inline `data:image/...` URI fetched and size-checked by the type's
   * loader. Anything else draws initials: satori would fetch a remote URL
   * itself at render time, with no timeout, size cap or host allow-list.
   */
  src?: string | null;
  size?: number;
}): OgElement {
  const ring = {
    display: 'flex',
    flexShrink: 0,
    boxSizing: 'border-box',
    width: size,
    height: size,
    borderRadius: size / 2,
    border: `3px solid ${ogColor.primary}`,
    backgroundColor: ogColor.raised,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  };
  if (src && INLINE_IMAGE.test(src))
    return h(
      'div',
      ring,
      img(src, size - 6, size - 6, {
        borderRadius: (size - 6) / 2,
        objectFit: 'cover',
      }),
    );
  if (glyph)
    return h(
      'div',
      ring,
      h(
        'div',
        text(Math.round(size * 0.42), 700, ogColor.primary, {
          fontFamily: ogFont.ada,
        }),
        glyph,
      ),
    );
  return h(
    'div',
    ring,
    h(
      'div',
      text(Math.round(size * 0.37), 700, ogColor.primary),
      initials(name),
    ),
  );
}

/**
 * An organisation's logo, whole and uncropped on a rounded tile as on the
 * site; without a usable inline image, the initials avatar.
 */
export function logoTile({
  name,
  src,
  size = 152,
}: {
  name: string;
  src?: string | null;
  size?: number;
}): OgElement {
  if (!src || !INLINE_IMAGE.test(src)) return avatar({ name, size });
  const inner = size - 2;
  return h(
    'div',
    {
      display: 'flex',
      flexShrink: 0,
      boxSizing: 'border-box',
      width: size,
      height: size,
      borderRadius: ogRadius.medium,
      border: `1px solid ${ogColor.border}`,
      backgroundColor: ogColor.raised,
      overflow: 'hidden',
    },
    img(src, inner, inner, { objectFit: 'contain' }),
  );
}

/** Accent stripe, a rule, and the canonical host with the studio credit. */
export function footer(host = '1694.io'): OgElement {
  return h(
    'div',
    {
      display: 'flex',
      flexShrink: 0,
      width: OG_INNER_WIDTH,
      height: 28,
      alignItems: 'center',
    },
    h('div', {
      display: 'flex',
      width: 80,
      height: 8,
      backgroundColor: ogColor.accent,
    }),
    h('div', {
      display: 'flex',
      flexGrow: 1,
      height: 3,
      backgroundColor: ogColor.border,
    }),
    h(
      'div',
      text(22, 600, ogColor.muted, { marginLeft: ogSpace['5'] }),
      `${host} · by 2 Lovelaces`,
    ),
  );
}

/** Penpot frame insets: header at y=56, footer ending 40px above the edge. */
const FRAME_TOP = 56;
const FRAME_BOTTOM = 40;

/**
 * The 1200×630 frame every object image uses: brand header, the type's body
 * (status chip, title, figures, bars), and the footer, on the dark page colour.
 */
export function ogFrame({
  section,
  host,
  children,
}: {
  section: string;
  host?: string;
  children: OgNode;
}): OgElement {
  return h(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      // satori defaults to content-box, which would add the padding outside.
      boxSizing: 'border-box',
      width: OG_WIDTH,
      height: OG_HEIGHT,
      padding: `${FRAME_TOP}px ${OG_PADDING}px ${FRAME_BOTTOM}px`,
      backgroundColor: ogColor.page,
      color: ogColor.text,
      fontFamily: ogFont.sans,
    },
    brandHeader(section),
    h(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        // Takes the space between header and footer and never pushes the
        // footer out: overflowing content is clipped inside the body.
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        minHeight: 0,
        overflow: 'hidden',
        paddingTop: 40,
        paddingBottom: ogSpace['5'],
        gap: ogSpace['4'],
      },
      children,
    ),
    footer(host),
  );
}

/** Lay pieces side by side with the Penpot 40px gutter, e.g. three threshold bars. */
export function row(...children: OgNode[]): OgElement {
  return h(
    'div',
    {
      display: 'flex',
      flexDirection: 'row',
      flexShrink: 0,
      gap: 40,
      alignItems: 'flex-start',
      width: OG_INNER_WIDTH,
    },
    ...children,
  );
}

/**
 * Stack pieces top to bottom with the Penpot 16px gap, filling what a `row`
 * leaves beside it, e.g. a status chip over a title next to an avatar.
 */
export function column(...children: OgNode[]): OgElement {
  return h(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 0,
      gap: ogSpace['4'],
      alignItems: 'flex-start',
    },
    ...children,
  );
}

/** Push what follows to the bottom of the frame body (figures and bars sit low). */
export const spacer = (): OgElement =>
  h('div', { display: 'flex', flexGrow: 1 });
