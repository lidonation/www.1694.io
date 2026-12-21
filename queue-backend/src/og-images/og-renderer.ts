import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { OG_HEIGHT, OG_WIDTH, ogFont } from './kit/tokens';
import type { OgNode } from './og-type';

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
 * falls back to it for that glyph.
 */
export function loadOgFonts(
  dir = process.env.OG_FONT_DIR || resolve(process.cwd(), 'assets/og-fonts'),
): Font[] {
  const font = (name: string, file: string, weight: Font['weight']): Font => ({
    name,
    data: readFileSync(join(dir, file)),
    weight,
    style: 'normal',
  });
  return [
    font(ogFont.sans, 'SourceSans3-Regular.ttf', 400),
    font(ogFont.sans, 'SourceSans3-SemiBold.ttf', 600),
    font(ogFont.sans, 'SourceSans3-Bold.ttf', 700),
    font(ogFont.ada, 'NotoSans-Regular-ada.ttf', 400),
    font(ogFont.ada, 'NotoSans-Bold-ada.ttf', 700),
  ];
}

/** satori (JSX to SVG) then resvg (SVG to PNG); no headless browser. */
export class OgRenderer {
  private fonts?: Font[];

  constructor(private readonly fontLoader: () => Font[] = loadOgFonts) {}

  async png(node: OgNode): Promise<Buffer> {
    this.fonts ??= this.fontLoader();
    const svg = await satori(node as Parameters<typeof satori>[0], {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      fonts: this.fonts,
    });
    return new Resvg(svg, { fitTo: { mode: 'width', value: OG_WIDTH } })
      .render()
      .asPng();
  }
}
