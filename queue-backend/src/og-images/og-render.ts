import { hasWideText } from './kit';
import { ogContentHash, stableJson } from './og-hash';
import type { OgWatchState } from './og-watch.state';
import { OG_MESSAGES } from './og-text';
import {
  OgTypeRegistry,
  throttleOf,
  type OgModel,
  type OgTypeDefinition,
} from './og-type';
import {
  enqueueOgRender,
  OG_DEFAULT_LOCALE,
  type OgLocale,
  type OgRenderJob,
  type OgRenderQueue,
  type OgSweepJob,
} from './queue';

export type OgRenderStore = {
  latestHash(
    type: string,
    id: string,
    locale: OgLocale,
  ): Promise<string | null>;
  save(
    type: string,
    id: string,
    hash: string,
    png: Buffer,
    locale: OgLocale,
  ): Promise<void>;
  /** Forget the object's images in every language: its rows and every stored PNG; true when one existed. */
  remove?(type: string, id: string): Promise<boolean>;
  /** Every object of the type with a stored image, for a sweep that lists none. */
  ids?(type: string): Promise<string[]>;
};
export type OgPngRenderer = {
  png(node: unknown, locale?: OgLocale): Promise<Buffer>;
};

/** The default-language outcome, with the other languages drawn alongside. */
export type OgRenderResult = (
  | {
      type: string;
      id: string;
      skipped: 'unknown-type' | 'missing' | 'frozen' | 'unchanged';
      hash?: string;
      removed?: boolean;
    }
  | { type: string; id: string; rendered: true; hash: string; bytes: number }
) & { translated?: OgLocale[] };

/** The type-agnostic render and sweep steps, free of BullMQ and Nest. */
export class OgRenderRunner {
  constructor(
    private readonly registry: OgTypeRegistry,
    private readonly store: OgRenderStore,
    private readonly renderer: OgPngRenderer,
    private readonly queue: OgRenderQueue,
    /** Languages drawn besides the default one. */
    private readonly translations: readonly OgLocale[] = [],
    /** The last epoch each once-per-epoch sweep covered. */
    private readonly epochs?: Pick<
      OgWatchState,
      'sweptEpoch' | 'saveSweptEpoch'
    >,
  ) {}

  async render({ type, id, source }: OgRenderJob): Promise<OgRenderResult> {
    const definition = this.registry.get(type);
    if (!definition) return { type, id, skipped: 'unknown-type' };
    const model = await definition.source(id);
    if (!model) {
      if (!definition.cadence.removeWhenMissing)
        return { type, id, skipped: 'missing' };
      if (!this.store.remove)
        throw new Error(`OG store cannot remove ${type}/${id}`);
      const removed = await this.store.remove(type, id);
      return { type, id, skipped: 'missing', removed };
    }
    const result = await this.draw(
      definition,
      id,
      model,
      OG_DEFAULT_LOCALE,
      source,
    );
    const translated: OgLocale[] = [];
    for (const locale of this.translations) {
      const drawn = await this.draw(definition, id, model, locale, source);
      if ('rendered' in drawn) translated.push(locale);
    }
    return translated.length ? { ...result, translated } : result;
  }

  private async draw(
    definition: OgTypeDefinition<any>,
    id: string,
    model: OgModel<any>,
    locale: OgLocale,
    source: OgRenderJob['source'],
  ): Promise<OgRenderResult> {
    const { type } = definition;
    const isDefault = locale === OG_DEFAULT_LOCALE;
    const data: unknown = model(locale);
    const input = definition.hashInput(data);
    // Images drawn before the Japanese and Chinese fonts show boxes for these
    // characters, so their hash moves once even though the figures did not.
    const wide = isDefault && hasWideText(stableJson(input));
    const latest = await this.store.latestHash(type, id, locale);
    // A job with no source is a change event (`OgRenderJob.source` is optional).
    // A backfill still compares translated images, so corrected wording reaches
    // objects whose figures are final, and the images `wide` marks.
    const scheduled =
      source === 'sweep' || (source === 'backfill' && isDefault && !wide);
    if (latest && scheduled && definition.cadence.frozen?.(data))
      return { type, id, skipped: 'frozen', hash: latest };
    const defaultInput = wide ? { glyphs: 'cjk', input } : input;
    const hash = ogContentHash(
      // The words are hashed too: a corrected translation is a new image.
      isDefault ? defaultInput : { locale, words: OG_MESSAGES[locale], input },
      definition.version ?? 1,
    );
    if (hash === latest) return { type, id, skipped: 'unchanged', hash };
    const png = await this.renderer.png(
      definition.render(data, locale),
      locale,
    );
    await this.store.save(type, id, hash, png, locale);
    return { type, id, rendered: true, hash, bytes: png.length };
  }

  /** Queue a render for every id the type still refreshes on its cadence. */
  async sweep({ type }: OgSweepJob) {
    const definition = this.registry.get(type);
    const sweep = definition?.cadence.sweep;
    if (!sweep) return { type, queued: 0, skipped: 'no-sweep' };
    const epoch = await sweep.epoch?.();
    if (epoch !== undefined && epoch === (await this.epochs.sweptEpoch(type)))
      return { type, queued: 0 };
    const ids = await (sweep.ids ? sweep.ids() : this.store.ids(type));
    for (const id of ids)
      await enqueueOgRender(this.queue, type, id, {
        throttleMs: throttleOf(definition),
        source: 'sweep',
      });
    // Saved last: a sweep that failed halfway runs again.
    if (epoch !== undefined) await this.epochs.saveSweptEpoch(type, epoch);
    return { type, queued: ids.length };
  }
}
