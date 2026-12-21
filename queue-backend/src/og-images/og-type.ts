import type { OgNode } from './kit/node';
import {
  assertOgTypesMatch,
  DEFAULT_OG_THROTTLE_MS,
  OG_TYPE_NAMES,
} from './queue';

/** A satori element, built with the kit (`./kit`). */
export type { OgNode } from './kit/node';

/**
 * One public object type that has an OG image. The worker, the sweeps and the
 * hash are driven only by this definition; nothing else branches on type.
 */
export type OgTypeDefinition<T = unknown> = {
  /** URL segment, e.g. `governance-action`. */
  type: string;
  /** Bump when the image for this type changes, so every hash moves. */
  version?: number;
  /** The figure model, or null when the object is gone or not public. */
  load(id: string): Promise<T | null>;
  /** Exactly the values the image shows; the hash covers nothing else. */
  hashInput(data: T): unknown;
  cadence: {
    /** Delay that collapses a burst of triggers into one render. */
    throttleMs?: number;
    /** Recurring refresh: a cron pattern and the ids still worth refreshing. */
    sweep?: { pattern: string; ids(): Promise<string[]> };
    /** Terminal state: once rendered, sweeps no longer touch the object. */
    frozen?(data: T): boolean;
    /**
     * When `load` returns null, delete the stored image so the page falls
     * back to the branded card (e.g. a note that is no longer public). `load`
     * must throw, not return null, when its source cannot be read.
     */
    removeWhenMissing?: boolean;
  };
  /**
   * Every public object of this type, for the one-off backfill (#802), in any
   * status. Omit it for objects rendered on demand (voters): the backfill
   * then refreshes only the ones that already have a stored image.
   */
  backfillIds?(): Promise<string[]>;
  render(data: T): OgNode;
};

export const defineOgType = <T>(definition: OgTypeDefinition<T>) => definition;

/** DI token for the registered types (`./types`). */
export const OG_TYPES = Symbol('OG_TYPES');

/**
 * The definitions the worker runs, checked against the shared
 * `OG_TYPE_NAMES` that the /og endpoint and page metadata read, so a type is
 * never rendered without being served or linked, or the reverse.
 */
export function checkedOgTypes(
  definitions: readonly OgTypeDefinition<any>[],
  names: readonly string[] = OG_TYPE_NAMES,
) {
  assertOgTypesMatch(
    definitions.map((definition) => definition.type),
    names,
  );
  return definitions;
}

export const throttleOf = (definition: OgTypeDefinition<any>) =>
  definition.cadence.throttleMs ?? DEFAULT_OG_THROTTLE_MS;

/** Look-up by type name; rejects duplicate registrations at boot. */
export class OgTypeRegistry {
  private readonly byType = new Map<string, OgTypeDefinition<any>>();

  constructor(definitions: readonly OgTypeDefinition<any>[]) {
    for (const definition of definitions) {
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(definition.type))
        throw new Error(`Invalid OG type name: ${definition.type}`);
      if (this.byType.has(definition.type))
        throw new Error(`OG type registered twice: ${definition.type}`);
      this.byType.set(definition.type, definition);
    }
  }

  get(type: string) {
    return this.byType.get(type);
  }

  list() {
    return [...this.byType.values()];
  }
}
