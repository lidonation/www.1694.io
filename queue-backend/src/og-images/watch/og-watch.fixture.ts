import type { OgPrints } from '../og-watch.state';
import type { OgRenderJob } from '../queue';
import { runOgWatch, type OgWatch } from './og-watch';

/** Saved state and render queue that outlive any one watcher, as Redis does. */
export function watchHarness() {
  const saved = new Map<string, OgPrints>();
  const renders: string[] = [];
  const delays = new Map<string, number>();
  const failures = { queue: false };
  const state = {
    seen: async (type: string) => saved.get(type) ?? null,
    saveSeen: async (type: string, prints: OgPrints) => {
      saved.set(type, new Map(prints));
    },
  };
  const queue = {
    add: async (
      _: string,
      { type, id }: OgRenderJob,
      opts: { delay: number },
    ) => {
      if (failures.queue) throw new Error('queue down');
      renders.push(`${type}/${id}`);
      delays.set(type, opts.delay);
    },
  };
  return {
    saved,
    delays,
    failures,
    run: (watch: OgWatch) => runOgWatch(watch, state, queue),
    /** Renders queued since the last call. */
    taken: () => renders.splice(0),
  };
}
