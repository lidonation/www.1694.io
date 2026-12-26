import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { bundleChunks } from './bundle-chunks.mjs';

const path = (relative) =>
  fileURLToPath(new URL(`../${relative}`, import.meta.url));

const { chunks, synchronous } = await bundleChunks({
  input: path('src/components/providers/BrowserAgentTools.tsx'),
  external: (id) => id === 'react' || id.startsWith('react/'),
  resolve: {
    alias: [
      { find: /^@\/(.*)$/, replacement: `${path('src')}/$1` },
      { find: /^zod$/, replacement: path('node_modules/zod') },
    ],
  },
});

const modules = (included) =>
  chunks
    .filter(({ fileName }) => synchronous.has(fileName) === included)
    .flatMap((chunk) => Object.keys(chunk.modules));
const isCatalogue = (id) => /\/packages\/agent-tools\/|\/zod\//.test(id);

assert.deepEqual(
  modules(true).filter(isCatalogue),
  [],
  'Every visitor would download the agent tools catalogue',
);
assert.ok(
  modules(false).some((id) => id.endsWith('/agent-tools/src/catalogue.ts')),
  'Expected the catalogue in a chunk of its own',
);
console.log('Agent tools production bundle: the catalogue is async-only.');
