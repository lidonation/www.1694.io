import { copyFile, mkdir } from 'node:fs/promises';

// Package the same fixtures and validator that the public app uses.
const source = new URL('../../frontend/', import.meta.url);
const target = new URL('../src/workstreams/generated/', import.meta.url);
await mkdir(target, { recursive: true });
await Promise.all([
  ['content/workstreams.en.json', 'workstreams.en.json'],
  ['content/groups.json', 'groups.json'],
  ['src/lib/workstreams/schema.mjs', 'schema.mjs'],
].map(([from, to]) => copyFile(new URL(from, source), new URL(to, target))));
