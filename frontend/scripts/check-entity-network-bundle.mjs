import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { bundleChunks } from './bundle-chunks.mjs';

const src = fileURLToPath(new URL('../src', import.meta.url));
/** The limit of docs/specs/911-entity-directory-views.md. */
const limit = 30 * 1024;

// The rest of the packages are in the cards already, or in every page.
const { chunks, synchronous } = await bundleChunks({
  input: `${src}/components/entities/EntityDirectoryPage.tsx`,
  resolve: { alias: { '@': src } },
  external: (id) =>
    !id.startsWith('.') &&
    !id.startsWith('/') &&
    !id.startsWith('@/') &&
    !id.startsWith('\0') &&
    !id.startsWith('d3-'),
});
const drawing = (chunk) =>
  Object.entries(chunk.modules).some(
    ([id, { renderedLength }]) =>
      renderedLength > 0 &&
      (/\/node_modules\/(?:.*\/)?d3-/.test(id) ||
        id.includes('/entities/network/')),
  );
assert.ok(chunks.some(drawing), 'Expected a chunk that draws the network');
assert.deepEqual(
  chunks
    .filter((chunk) => synchronous.has(chunk.fileName) && drawing(chunk))
    .map(({ fileName }) => fileName),
  [],
  'The cards and the table must not load the code of the network',
);
const added = chunks
  .filter(({ fileName }) => !synchronous.has(fileName))
  .reduce((sum, { code }) => sum + gzipSync(code).length, 0);
assert.ok(
  added <= limit,
  `The network adds ${added} bytes compressed, over its limit of ${limit}`,
);
console.log(
  `Entity directory bundle: the network loads on demand, ${added} bytes compressed.`,
);
