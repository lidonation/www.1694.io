import type { OgTypeDefinition } from './og-type';
import { enqueueOgRender, OG_TYPE_PATTERN, type OgRenderQueue } from './queue';

/**
 * Gap between two backfill renders (#802): about 30 a minute, well inside what
 * the worker clears at concurrency 2, so event renders never wait behind it.
 */
export const DEFAULT_OG_BACKFILL_SPACING_MS = 2_000;
/** A day between renders is a typo, not a throttle. */
const MAX_SPACING_MS = 60 * 60_000;

export type OgBackfillPlan = { type: string; ids: string[]; error?: string };

/**
 * Every object to render, per type: the type's public objects plus every
 * object that already has a stored image. A type that cannot be listed is
 * reported with its error and no ids; the other types still run.
 */
export async function planOgBackfill(
  definitions: readonly OgTypeDefinition<any>[],
  storedIds: (type: string) => Promise<string[]>,
  only?: readonly string[],
): Promise<OgBackfillPlan[]> {
  const names = new Set(definitions.map((definition) => definition.type));
  for (const name of only ?? [])
    if (!names.has(name)) throw new Error(`Unknown OG type: ${name}`);
  const plan: OgBackfillPlan[] = [];
  for (const definition of definitions) {
    if (only && !only.includes(definition.type)) continue;
    try {
      const listed = (await definition.backfillIds?.()) ?? [];
      const stored = await storedIds(definition.type);
      plan.push({
        type: definition.type,
        ids: [...new Set([...listed, ...stored])],
      });
    } catch (error) {
      plan.push({
        type: definition.type,
        ids: [],
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return plan;
}

/**
 * Queue the plan as backfill renders spaced `spacingMs` apart. Like sweeps,
 * they skip a frozen object that already has an image and any object whose
 * hash did not move; their own key (`ogRenderJobId`) means they never swallow
 * a pending change event or a scheduled sweep.
 */
export async function enqueueOgBackfill(
  queue: OgRenderQueue,
  plan: readonly OgBackfillPlan[],
  { spacingMs }: { spacingMs: number },
) {
  let queued = 0;
  for (const { type, ids } of plan)
    for (const id of ids) {
      await enqueueOgRender(queue, type, id, {
        throttleMs: queued * spacingMs,
        source: 'backfill',
      });
      queued++;
    }
  return { queued, lastDelayMs: Math.max(0, queued - 1) * spacingMs };
}

export type OgBackfillArgs = {
  types: string[] | undefined;
  spacingMs: number;
  dryRun: boolean;
};

export const OG_BACKFILL_USAGE =
  'Usage: backfill-og-images [--dry-run] [--spacing-ms=<ms>] [<type> ...]';

export function parseOgBackfillArgs(args: readonly string[]): OgBackfillArgs {
  const types: string[] = [];
  let spacingMs = DEFAULT_OG_BACKFILL_SPACING_MS;
  let dryRun = false;
  for (const arg of args) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg.startsWith('--spacing-ms=')) {
      const value = arg.slice('--spacing-ms='.length);
      spacingMs = Number(value);
      if (!/^\d+$/.test(value) || spacingMs > MAX_SPACING_MS)
        throw new Error(
          `Invalid --spacing-ms "${value}". ${OG_BACKFILL_USAGE}`,
        );
    } else if (OG_TYPE_PATTERN.test(arg)) types.push(arg);
    else throw new Error(`Unexpected argument "${arg}". ${OG_BACKFILL_USAGE}`);
  }
  return { types: types.length ? types : undefined, spacingMs, dryRun };
}
