import type { OgNode } from './kit/node';
import {
  assertOgTypesMatch,
  DEFAULT_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  OG_TYPE_NAMES,
  type OgLocale,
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
  /** The English figure model, or null when the object is gone or not public. */
  load(id: string): Promise<T | null>;
  /**
   * Reads the object once and builds its figure model in any language, so all
   * of an object's images show the same figures. Null like `load`.
   */
  source(id: string): Promise<OgModel<T> | null>;
  /** Exactly the values the image shows; the hash covers nothing else. */
  hashInput(data: T): unknown;
  cadence: {
    /** Delay that collapses a burst of triggers into one render. */
    throttleMs?: number;
    /**
     * Recurring refresh: a cron pattern and the ids still worth refreshing,
     * by default every object with a stored image. With `epoch`, only the
     * first run that sees a new epoch refreshes them.
     */
    sweep?: {
      pattern: string;
      ids?(): Promise<string[]>;
      epoch?(): Promise<number>;
    };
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
  render(data: T, locale?: OgLocale): OgNode;
};

/** One object's figure model, formatted and worded for a language. */
export type OgModel<T> = (locale: OgLocale) => T;

type OgTypeInput<T> = Omit<OgTypeDefinition<T>, 'load' | 'source'> &
  (Pick<OgTypeDefinition<T>, 'source'> | Pick<OgTypeDefinition<T>, 'load'>);

/** A type with one model for every language may give `load` instead of `source`. */
export function defineOgType<T>(input: OgTypeInput<T>): OgTypeDefinition<T> {
  if ('source' in input)
    return {
      ...input,
      load: async (id) => (await input.source(id))?.(OG_DEFAULT_LOCALE) ?? null,
    };
  return {
    ...input,
    async source(id) {
      const data = await input.load(id);
      return data === null || data === undefined ? null : () => data;
    },
  };
}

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
