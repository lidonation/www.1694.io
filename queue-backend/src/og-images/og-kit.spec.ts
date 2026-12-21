import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  adaValue,
  avatar,
  brandHeader,
  column,
  countValue,
  figureSlot,
  footer,
  initials,
  ogColor,
  ogFont,
  ogFrame,
  ogSpace,
  row,
  spacer,
  splitBar,
  statusChip,
  tallyPercent,
  thresholdBar,
  thresholdGeometry,
  thresholdPercent,
  title,
  truncate,
  turnoutBar,
  type OgElement,
  type OgNode,
} from './kit';
import designTokens from './kit/generated/design-tokens';
import { ogContentHash } from './og-hash';
import { OgRenderRunner } from './og-render';
import { OgRenderer } from './og-renderer';
import { checkedOgTypes, defineOgType, OgTypeRegistry } from './og-type';
import { OG_TYPE_NAMES } from './queue';
import { OG_TYPE_DEFINITIONS } from './types';

const LONG_TITLE =
  'Withdraw ₳ 12,500,000 for the 2027 Cardano developer ecosystem, covering tooling grants, documentation, ' +
  'audits, education and community events across every region, with quarterly milestones and public reporting';

/** Every string a node tree would draw, in order. */
const texts = (node: OgNode): string[] => {
  if (node === null || node === undefined || node === false) return [];
  if (typeof node === 'string' || typeof node === 'number')
    return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts(node.props.children);
};

/** A PNG's pixel size, read from its IHDR chunk. */
const pngSize = (png: Buffer) => ({
  width: png.readUInt32BE(16),
  height: png.readUInt32BE(20),
});

const renderer = new OgRenderer();
const inFrame = (body: OgNode) =>
  ogFrame({ section: 'Fixture', children: body });

/** One fixture per kit piece, including the edge cases the ticket names. */
const fixtures: Record<string, OgNode> = {
  'brand header': brandHeader('Governance action'),
  'title, long': title(LONG_TITLE, 'Treasury withdrawal · expires epoch 612'),
  'title, short without kicker': title('Hard fork to protocol version 11'),
  'status chips': row(
    statusChip('Voting open', 'info'),
    statusChip('Ratified', 'ok'),
    statusChip('Open', 'warn'),
    statusChip('Expired', 'bad'),
  ),
  'figure slot, zero values': row(
    figureSlot({
      label: 'Voting power',
      value: adaValue(0, 'en', 'short', 'headline'),
    }),
    figureSlot({
      label: 'Delegators',
      value: countValue(0, 'en'),
      delta: { text: '+0 this epoch', tone: 'neutral' },
    }),
    figureSlot({
      label: 'Participation',
      value: '94%',
      note: 'last 100 actions',
    }),
  ),
  'threshold bars, 100%+ and does not vote': row(
    thresholdBar({
      label: 'DReps',
      yesPercentage: 62.4,
      threshold: 67,
      width: 331,
    }),
    thresholdBar({
      label: 'SPOs',
      yesPercentage: null,
      threshold: null,
      doesNotVote: true,
      width: 331,
    }),
    thresholdBar({
      label: 'Constitutional Committee',
      yesPercentage: 112,
      threshold: 104,
      passing: true,
      figure: '5 of 7 Yes',
      width: 331,
    }),
  ),
  'turnout bar': turnoutBar({
    label: 'Turnout',
    count: 412,
    eligible: 1318,
    unit: 'DReps',
    note: `${adaValue(2_140_000_000, 'en', 'short', 'headline')} stake behind responses · 31.6% of active stake`,
  }),
  'turnout bar, stake headline': turnoutBar({
    label: 'Turnout',
    count: 71.8,
    eligible: 100,
    unit: '',
    figure: '71.8% of active stake',
    note: `${adaValue(16_900_000_000, 'en', 'short', 'headline')} stake voted`,
    width: 331,
  }),
  'turnout bar, zero eligible': turnoutBar({
    label: 'Turnout',
    count: 0,
    eligible: 0,
    unit: 'responses',
  }),
  'split bar': splitBar({
    label: 'Top answers',
    figure: '412 responses',
    segments: [
      { label: 'Yes', percentage: 58 },
      { label: 'No', percentage: 27 },
      { label: 'Unsure', percentage: 15 },
    ],
  }),
  'split bar, empty': splitBar({
    label: 'Top answers',
    figure: '0 responses',
    segments: [],
  }),
  'avatar, missing image': avatar({ name: 'Ada Lovelace' }),
  'avatar, ADA mark': avatar({ name: 'stake1u8kq…v3n7d', glyph: '₳' }),
  'column beside an avatar': row(
    avatar({ name: 'Ada Lovelace Governance Collective' }),
    column(
      statusChip('Active', 'ok'),
      title(LONG_TITLE, 'drep1x9d4a8vq…2k0lp'),
    ),
  ),
  footer: footer(),
};

describe('OG component kit', () => {
  it.each(Object.entries(fixtures))(
    '%s matches its fixture and renders a 1200×630 PNG',
    async (name, node) => {
      expect(node).toMatchSnapshot();
      const png = await renderer.png(inFrame(node));
      expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
    },
  );

  it('clamps a long title to two lines and cuts it at a word with an ellipsis', () => {
    const [headline] = texts(title(LONG_TITLE));
    expect(headline.length).toBeLessThanOrEqual(140);
    expect(headline.endsWith('…')).toBe(true);
    expect(LONG_TITLE.startsWith(headline.slice(0, -1))).toBe(true);
    expect(headline.slice(0, -1)).not.toMatch(/\s$/);
    const [headlineNode] = title(LONG_TITLE, 'Kicker').props
      .children as OgElement[];
    expect(headlineNode.props.style).toMatchObject({
      lineClamp: 2,
      overflow: 'hidden',
    });
  });

  it('keeps short text whole and handles strings with no spaces', () => {
    expect(truncate('  Short   title ', 20)).toBe('Short title');
    expect(truncate('x'.repeat(50), 10)).toBe(`${'x'.repeat(9)}…`);
  });

  it('draws a 100%+ share at full width but still prints the real figure', () => {
    expect(thresholdGeometry(112, 104)).toEqual({ fill: 1, mark: 1 });
    expect(thresholdGeometry(-5, null)).toEqual({ fill: 0, mark: null });
    expect(
      texts(
        thresholdBar({ label: 'DReps', yesPercentage: 112, threshold: 104 }),
      ),
    ).toEqual(['DReps', '112.0% Yes', '· needs 104%']);
  });

  it('sizes split segments by share, clamps them, and labels each with a whole percent', () => {
    const bar = splitBar({
      label: 'Top answers',
      figure: '9 responses',
      width: 516,
      segments: [
        { label: 'Yes', percentage: 58 },
        { label: 'No', percentage: 140 },
        { label: 'Unsure', percentage: -3 },
      ],
    });
    expect(texts(bar)).toEqual([
      'Top answers',
      '9 responses',
      'Yes 58%',
      'No 100%',
      'Unsure 0%',
    ]);
    const [, , track] = bar.props.children as OgElement[];
    const widths = (track.props.children as OgNode[])
      .filter((node): node is OgElement => Boolean(node))
      .map((node) => (node.props.style as { width: number }).width);
    expect(widths).toEqual([298, 514]);
  });

  it('falls back to initials when an avatar has no image', () => {
    expect(texts(avatar({ name: 'Ada Lovelace' }))).toEqual(['AL']);
    expect(initials('drep1qx…')).toBe('DR');
    expect(initials('')).toBe('?');
  });

  it('draws a fixed glyph instead of initials, in the font that carries ₳', () => {
    const mark = avatar({ name: 'stake1u8kq…v3n7d', glyph: '₳' });
    expect(texts(mark)).toEqual(['₳']);
    expect(JSON.stringify(mark)).toContain(ogFont.ada);
    // A photo still wins over the glyph.
    expect(
      texts(
        avatar({
          name: 'x',
          glyph: '₳',
          src: 'data:image/png;base64,iVBORw0KGgo=',
        }),
      ),
    ).toEqual([]);
  });

  it('never hands satori a remote avatar URL to fetch', () => {
    for (const src of [
      'https://example.com/a.png',
      'http://169.254.169.254/latest',
      'file:///etc/passwd',
      'data:text/html;base64,PHA+',
    ])
      expect(texts(avatar({ name: 'Ada Lovelace', src }))).toEqual(['AL']);
    const inline = avatar({
      name: 'Ada Lovelace',
      src: 'data:image/png;base64,iVBORw0KGgo=',
    });
    expect(texts(inline)).toEqual([]);
    expect(JSON.stringify(inline)).toContain('data:image/png;base64,');
  });

  it('prints figures with the same formatters the site uses', () => {
    expect(
      texts(
        thresholdBar({
          label: 'DReps',
          yesPercentage: 62.4,
          threshold: 66.666,
        }),
      ),
    ).toEqual([
      'DReps',
      `${tallyPercent(62.4, 'en')} Yes`,
      `· needs ${thresholdPercent(66.666, 'en')}`,
    ]);
    expect(
      texts(
        turnoutBar({
          label: 'Turnout',
          count: 412,
          eligible: 1318,
          unit: 'DReps',
        }),
      ),
    ).toContain(`${countValue(412, 'en')} of ${countValue(1318, 'en')} DReps`);
    expect(adaValue(48_200_000, 'en', 'short', 'headline')).toBe(
      '₳\u00a048.2M',
    );
  });

  it('takes its colours and spacing from the site token source', () => {
    expect(ogColor.page).toBe(
      designTokens.color['surface-page'].$extensions[
        'io.1694.mode'
      ].dark.toUpperCase(),
    );
    expect(ogSpace['8']).toBe(64);
    // No colour literals in the kit: every colour is a token.
    const kit = readFileSync(join(__dirname, 'kit', 'kit.ts'), 'utf8');
    expect(kit).not.toMatch(/['"`]#[0-9a-fA-F]{3,8}['"`]/);
  });

  it('draws the ₳ sign from the embedded fallback font, not a missing glyph box', async () => {
    const withAda = await renderer.png(
      inFrame(figureSlot({ label: 'Voting power', value: '₳ 48.2M' })),
    );
    const withoutAda = await renderer.png(
      inFrame(figureSlot({ label: 'Voting power', value: '  48.2M' })),
    );
    expect(withAda.equals(withoutAda)).toBe(false);
  });
});

type Dummy = {
  name: string;
  yes: number;
  threshold: number;
  status: 'open' | 'enacted';
};

/** A type that lives only in this test: one definition, no queue/endpoint/metadata edits. */
const dummyType = defineOgType<Dummy>({
  type: 'dummy',
  load: async (id) =>
    id === 'missing'
      ? null
      : { name: `Dummy ${id}`, yes: 70.5, threshold: 67, status: 'open' },
  hashInput: ({ name, yes, threshold, status }) => ({
    name,
    yes,
    threshold,
    status,
  }),
  cadence: { frozen: (data) => data.status === 'enacted' },
  render: (data) =>
    ogFrame({
      section: 'Dummy',
      children: [
        statusChip('Voting open', 'info'),
        title(data.name),
        spacer(),
        thresholdBar({
          label: 'DReps',
          yesPercentage: data.yes,
          threshold: data.threshold,
          passing: true,
        }),
      ],
    }),
});

describe('OG type registry', () => {
  it('renders, hashes and stores a type registered only in a test', async () => {
    const saved: { type: string; id: string; hash: string; png: Buffer }[] = [];
    const runner = new OgRenderRunner(
      new OgTypeRegistry(checkedOgTypes([dummyType], ['dummy'])),
      {
        latestHash: async () => null,
        save: async (type, id, hash, png) => {
          saved.push({ type, id, hash, png });
        },
      },
      renderer,
      { add: vi.fn() },
    );
    const result = await runner.render({ type: 'dummy', id: 'a' });
    expect(result).toMatchObject({ type: 'dummy', id: 'a', rendered: true });
    expect(saved).toHaveLength(1);
    expect(saved[0].hash).toBe(
      ogContentHash({
        name: 'Dummy a',
        yes: 70.5,
        threshold: 67,
        status: 'open',
      }),
    );
    expect(pngSize(saved[0].png)).toEqual({ width: 1200, height: 630 });
  });

  it('refuses a definition missing from the shared names, and a name with no definition', () => {
    expect(() => checkedOgTypes([dummyType], [])).toThrow(
      /not in OG_TYPE_NAMES: dummy/,
    );
    expect(() => checkedOgTypes([], ['dummy'])).toThrow(
      /no definition for dummy/,
    );
    expect(() => checkedOgTypes([dummyType, dummyType], ['dummy'])).toThrow(
      /registered twice/,
    );
    const badName = defineOgType<Dummy>({ ...dummyType, type: 'Bad/Type' });
    expect(() => checkedOgTypes([badName], ['Bad/Type'])).toThrow(
      /not a valid type name: Bad\/Type/,
    );
  });

  it('ships definitions that match the shared names', () => {
    expect(() => checkedOgTypes(OG_TYPE_DEFINITIONS)).not.toThrow();
    expect(
      OG_TYPE_DEFINITIONS.map((definition) => definition.type).sort(),
    ).toEqual([...OG_TYPE_NAMES].sort());
  });
});
