import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { OG_HEIGHT, OG_WIDTH, ogFont } from './kit/tokens';
import type { OgNode } from './og-type';
import { OG_DEFAULT_LOCALE, type OgLocale } from './queue';

export { OG_HEIGHT, OG_WIDTH };

type Font = {
  name: string;
  data: Buffer;
  weight: 400 | 600 | 700;
  style: 'normal';
};

/**
 * Source Sans 3 (OFL), the site and Penpot font, shipped with the worker, and
 * a Noto Sans subset (OFL) holding only ₳, which Source Sans 3 lacks; satori
 * falls back to it for that glyph. Noto Sans JP and SC subsets (OFL) follow
 * for Japanese and Chinese text; they draw shared characters differently, so
 * the image's own language goes first.
 */
export function loadOgFonts(
  locale: OgLocale = OG_DEFAULT_LOCALE,
  dir = process.env.OG_FONT_DIR || resolve(process.cwd(), 'assets/og-fonts'),
): Font[] {
  const font = (name: string, file: string, weight: Font['weight']): Font => ({
    name,
    data: readFileSync(join(dir, file)),
    weight,
    style: 'normal',
  });
  const cjk = (locale === 'zh' ? ['SC', 'JP'] : ['JP', 'SC']).flatMap(
    (script) => [
      font(`Noto Sans ${script}`, `NotoSans${script}-Regular-subset.otf`, 400),
      font(`Noto Sans ${script}`, `NotoSans${script}-Bold-subset.otf`, 700),
    ],
  );
  return [
    font(ogFont.sans, 'SourceSans3-Regular.ttf', 400),
    font(ogFont.sans, 'SourceSans3-SemiBold.ttf', 600),
    font(ogFont.sans, 'SourceSans3-Bold.ttf', 700),
    font(ogFont.ada, 'NotoSans-Regular-ada.ttf', 400),
    font(ogFont.ada, 'NotoSans-Bold-ada.ttf', 700),
    ...cjk,
  ];
}

/** satori (JSX to SVG) then resvg (SVG to PNG); no headless browser. */
export class OgRenderer {
  /** One list per font order: satori parses a list once and reuses it. */
  private readonly fonts = new Map<OgLocale, Font[]>();

  constructor(
    private readonly fontLoader: (locale: OgLocale) => Font[] = loadOgFonts,
  ) {}

  async png(
    node: OgNode,
    locale: OgLocale = OG_DEFAULT_LOCALE,
  ): Promise<Buffer> {
    const order = locale === 'zh' ? locale : OG_DEFAULT_LOCALE;
    let fonts = this.fonts.get(order);
    if (!fonts) {
      fonts = this.fontLoader(order);
      this.fonts.set(order, fonts);
    }
    const svg = await satori(node as Parameters<typeof satori>[0], {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      fonts,
    });
    return new Resvg(svg, { fitTo: { mode: 'width', value: OG_WIDTH } })
      .render()
      .asPng();
  }
}
