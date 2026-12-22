/**
 * Open Graph render queue contract (#793), shared by the backend (which
 * enqueues on change events) and the queue backend (which renders).
 *
 * A render is keyed by object, not by trigger: every enqueue for one object
 * carries the same deduplication id, so a burst of change events while a
 * render is still waiting collapses into that one render.
 */

/** Objects live in the existing RustFS bucket under this prefix. */
export const OG_KEY_PREFIX = 'og';

/** Storage key of one rendered image; the /og endpoint reads the same key. */
export const ogImageKey = (type: string, id: string, hash: string) =>
  `${OG_KEY_PREFIX}/${type}/${encodeURIComponent(id)}/${hash}.png`;

/** BullMQ queue that renders OG images. */
export const OG_QUEUE = 'og-images';

/** Job names on {@link OG_QUEUE}. */
export const OG_RENDER_JOB = 'og-render';
export const OG_SWEEP_JOB = 'og-sweep';
export const OG_CLEANUP_JOB = 'og-cleanup';

/** Default delay that collapses bursts when a type sets no throttle. */
export const DEFAULT_OG_THROTTLE_MS = 60_000;

/**
 * Who asked for the render; sweeps and the one-off backfill (#802) leave
 * frozen objects alone.
 */
export type OgRenderSource = 'event' | 'sweep' | 'backfill';

export type OgRenderJob = { type: string; id: string; source?: OgRenderSource };
export type OgSweepJob = { type: string };

/**
 * Stable per-object key: `og:<type>:<id>` for change events,
 * `og-sweep:<type>:<id>` for sweeps and `og-backfill:<type>:<id>` for the
 * backfill. Sweeps get their own key so a change event is never folded into a
 * pending sweep job, which would skip it as frozen and lose the change. The
 * backfill gets its own so a render it holds for hours never swallows the
 * scheduled sweeps of that object.
 */
export const ogRenderJobId = (
  type: string,
  id: string,
  source: OgRenderSource = 'event',
) => `${source === 'event' ? 'og' : `og-${source}`}:${type}:${id}`;

/** The slice of a BullMQ queue the enqueue helper needs. */
export type OgRenderQueue = {
  add(
    name: string,
    data: OgRenderJob,
    opts: {
      delay: number;
      deduplication: { id: string; keepLastIfActive?: boolean };
      removeOnComplete: boolean | number;
      removeOnFail: boolean | number;
    },
  ): Promise<unknown>;
};

/**
 * Queue a render of one object after `throttleMs`. Further calls for the same
 * object are dropped while that render waits, so ten triggers in a minute
 * produce one render; calls during the render leave a single follow-up. BullMQ custom job ids may not contain `:`, and object ids
 * can, so the per-object key is the deduplication id rather than the job id.
 */
export async function enqueueOgRender(
  queue: OgRenderQueue,
  type: string,
  id: string,
  options: { throttleMs?: number; source?: OgRenderSource } = {},
) {
  const throttleMs = options.throttleMs ?? DEFAULT_OG_THROTTLE_MS;
  const source = options.source ?? 'event';
  await queue.add(
    OG_RENDER_JOB,
    { type, id, source },
    {
      delay: Math.max(0, throttleMs),
      // A change that lands mid-render queues one follow-up, so it is not lost.
      deduplication: {
        id: ogRenderJobId(type, id, source),
        keepLastIfActive: true,
      },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
}

export * from './og-types';
