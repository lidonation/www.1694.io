import { readPublicEnv } from './publicEnv';

/** Site-wide ADA Handle switch, read per request so a redeploy can turn it off.
 * Off means no chip, no passive lookup, no `$handle` search and no
 * `/voters/$name` resolution: addresses render as they did before handles. */
export function adaHandlesEnabled(): boolean {
  return readPublicEnv('adaHandles') === 'true';
}
