import type { OgPrints, OgWatchState } from '../og-watch.state';
import { enqueueOgRender, type OgRenderQueue, type OgTypeName } from '../queue';

export type OgRenderTarget = {
  type: OgTypeName;
  id: string;
  throttleMs: number;
};

export type OgObservation = {
  /** Changes exactly when the object's image would. */
  print: string;
  /** Final state: a change is reported once, then the object is forgotten. */
  final?: boolean;
  /** Other images that show this object; read only when it changed. */
  related?: () => Promise<OgRenderTarget[]>;
};

export type OgView = {
  current: ReadonlyMap<string, OgObservation>;
  /** Why an object could not be read, by id. Its last print is kept. */
  unread?: ReadonlyMap<string, string>;
};

/** Notices when the share images of one type are out of date (#813). */
export type OgWatch = {
  type: OgTypeName;
  throttleMs: number;
  /** Throws when its source cannot be read. */
  observe(previous: OgPrints): Promise<OgView>;
};

/** DI token for the registered watchers. */
export const OG_WATCHES = Symbol('OG_WATCHES');

const READ_CONCURRENCY = 4;

/** Reads every object; one that fails is noted, so it never hides changes to the others. */
export async function readEach<R>(
  ids: readonly string[],
  read: (id: string) => Promise<R>,
) {
  const records = new Map<string, R>();
  const unread = new Map<string, string>();
  for (let i = 0; i < ids.length; i += READ_CONCURRENCY)
    await Promise.all(
      ids.slice(i, i + READ_CONCURRENCY).map(async (id) => {
        try {
          records.set(id, await read(id));
        } catch (error) {
          unread.set(
            id,
            error instanceof Error ? error.message : String(error),
          );
        }
      }),
    );
  return { records, unread };
}

/**
 * One run: compare what the watcher sees with the saved view and queue a
 * render per change. The first run only records what it sees; the sweeps cover
 * anything older. The view is saved last, so a run that fails before that
 * leaves the same changes for the next one. Queuing them twice is harmless:
 * the queue folds repeats of one object into the render already waiting.
 */
export async function runOgWatch(
  { type, throttleMs, observe }: OgWatch,
  state: Pick<OgWatchState, 'seen' | 'saveSeen'>,
  queue: OgRenderQueue,
) {
  const previous = await state.seen(type);
  const { current, unread = new Map<string, string>() } = await observe(
    previous ?? new Map(),
  );
  const changed = previous
    ? [...current].filter(([id, { print }]) => previous.get(id) !== print)
    : [];
  let queued = 0;
  for (const [id, { related }] of changed)
    for (const target of [
      { type, id, throttleMs },
      ...((await related?.()) ?? []),
    ]) {
      await enqueueOgRender(queue, target.type, target.id, {
        throttleMs: target.throttleMs,
      });
      queued++;
    }
  const next = new Map(
    [...current].flatMap(([id, { print, final }]) =>
      final ? [] : [[id, print] as const],
    ),
  );
  for (const id of unread.keys()) {
    const print = previous?.get(id);
    if (print !== undefined) next.set(id, print);
  }
  if (!previous || changed.length || next.size !== previous.size)
    await state.saveSeen(type, next);
  if (unread.size) {
    const [[id, reason]] = unread;
    throw new Error(
      `${unread.size} ${type} records could not be read; the next run checks them again. First: ${id} (${reason})`,
    );
  }
  return { type, watched: next.size, changed: changed.length, queued };
}
