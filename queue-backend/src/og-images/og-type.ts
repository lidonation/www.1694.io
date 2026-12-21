import { DEFAULT_OG_THROTTLE_MS } from './queue';

/**
 * A satori element. Types build these with plain objects
 * (`{ type: 'div', props: { style, children } }`) or the kit from #803.
 */
export type OgNode =
  | string
  | number
  | null
  | undefined
  | OgNode[]
  | { type: string; props: Record<string, unknown> & { children?: OgNode } };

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
  };
  render(data: T): OgNode;
};

export const defineOgType = <T>(definition: OgTypeDefinition<T>) => definition;

/** DI token for the registered types; #803 supplies the real list. */
export const OG_TYPES = Symbol('OG_TYPES');
export const DEFAULT_OG_TYPES: readonly OgTypeDefinition<any>[] = [];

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
