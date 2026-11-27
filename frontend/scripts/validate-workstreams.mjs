import { readFileSync } from 'node:fs';
import { parseWorkstreams } from '../src/lib/workstreams/schema.mjs';

const json = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const result = parseWorkstreams(
  process.argv[2]
    ? JSON.parse(readFileSync(process.argv[2], 'utf8'))
    : json('../content/workstreams.en.json'),
  json('../content/groups.json'),
);
console.log(`Validated ${result.sections.length} workstream sections`);
