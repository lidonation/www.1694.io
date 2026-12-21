import { ogContentHash } from './og-hash';
import { OgTypeRegistry, throttleOf } from './og-type';
import {
  enqueueOgRender,
  type OgRenderJob,
  type OgRenderQueue,
  type OgSweepJob,
} from './queue';

export type OgRenderStore = {
  latestHash(type: string, id: string): Promise<string | null>;
  save(type: string, id: string, hash: string, png: Buffer): Promise<void>;
  /** Forget the object's image: its row and every stored PNG; true when one existed. */
  remove?(type: string, id: string): Promise<boolean>;
};
export type OgPngRenderer = { png(node: unknown): Promise<Buffer> };

export type OgRenderResult =
  | {
      type: string;
      id: string;
      skipped: 'unknown-type' | 'missing' | 'frozen' | 'unchanged';
      hash?: string;
      removed?: boolean;
    }
  | { type: string; id: string; rendered: true; hash: string; bytes: number };

/** The type-agnostic render and sweep steps, free of BullMQ and Nest. */
export class OgRenderRunner {
  constructor(
    private readonly registry: OgTypeRegistry,
    private readonly store: OgRenderStore,
    private readonly renderer: OgPngRenderer,
    private readonly queue: OgRenderQueue,
  ) {}

  async render({ type, id, source }: OgRenderJob): Promise<OgRenderResult> {
    const definition = this.registry.get(type);
    if (!definition) return { type, id, skipped: 'unknown-type' };
    const data = await definition.load(id);
    if (data === null || data === undefined) {
      if (!definition.cadence.removeWhenMissing)
        return { type, id, skipped: 'missing' };
      if (!this.store.remove)
        throw new Error(`OG store cannot remove ${type}/${id}`);
      const removed = await this.store.remove(type, id);
      return { type, id, skipped: 'missing', removed };
    }
    const latest = await this.store.latestHash(type, id);
    // A job with no source is a change event (`OgRenderJob.source` is optional).
    const scheduled = source === 'sweep' || source === 'backfill';
    if (latest && scheduled && definition.cadence.frozen?.(data))
      return { type, id, skipped: 'frozen', hash: latest };
    const hash = ogContentHash(
      definition.hashInput(data),
      definition.version ?? 1,
    );
    if (hash === latest) return { type, id, skipped: 'unchanged', hash };
    const png = await this.renderer.png(definition.render(data));
    await this.store.save(type, id, hash, png);
    return { type, id, rendered: true, hash, bytes: png.length };
  }

  /** Queue a render for every id the type still refreshes on its cadence. */
  async sweep({ type }: OgSweepJob) {
    const definition = this.registry.get(type);
    if (!definition?.cadence.sweep) return { type, queued: 0 };
    const ids = await definition.cadence.sweep.ids();
    for (const id of ids)
      await enqueueOgRender(this.queue, type, id, {
        throttleMs: throttleOf(definition),
        source: 'sweep',
      });
    return { type, queued: ids.length };
  }
}
