import raw from '../../../content/workstreams.en.json';
import rawCarriers from '../../../content/groups.json';
import { parseWorkstreams, carrierSchema } from './schema.mjs';

export const carriers = rawCarriers.map((carrier) =>
  carrierSchema.parse(carrier),
);
export const workstreams = parseWorkstreams(raw, carriers);
export type WorkstreamsContent = ReturnType<typeof parseWorkstreams>;
export type Carrier = (typeof carriers)[number];
