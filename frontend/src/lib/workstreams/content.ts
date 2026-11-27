import raw from '../../../content/workstreams.en.json';
import carriers from '../../../content/groups.json';
import { parseWorkstreams } from './schema.mjs';

export const workstreams = parseWorkstreams(raw, carriers);
export { carriers };
export type WorkstreamsContent = ReturnType<typeof parseWorkstreams>;
export type Carrier = (typeof carriers)[number] & {
  page?: string;
  logo?: string;
};
