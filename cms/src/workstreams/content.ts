import raw from './generated/workstreams.en.json';
import carriers from './generated/groups.json';
import { editorialParser, parseWorkstreams } from './generated/schema.mjs';

export const workstreamsSlug = 'cip-1694-workstreams' as const;
export const bundledWorkstreams = parseWorkstreams(raw, carriers);
export const carrierNames = new Map(carriers.map(({ slug, name }) => [slug, name]));
export const parseContent = editorialParser(carriers, bundledWorkstreams);
