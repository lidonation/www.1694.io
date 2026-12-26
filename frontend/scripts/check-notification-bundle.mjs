import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { bundleChunks } from './bundle-chunks.mjs';

const drawer = fileURLToPath(
  new URL(
    '../src/components/molecules/NotificationDrawer.tsx',
    import.meta.url,
  ),
);

// Isolate the drawer's Markdown graph from the other drawer dependencies.
const { chunks, synchronous } = await bundleChunks({
  input: drawer,
  external: (id, importer) =>
    id === 'react' ||
    id.startsWith('react/') ||
    (importer === drawer &&
      id !== 'react-markdown' &&
      !id.startsWith('.') &&
      !id.startsWith('/')),
});

const markdownChunks = chunks.filter((chunk) =>
  Object.entries(chunk.modules).some(
    ([id, module]) =>
      id.includes('/react-markdown/') && module.renderedLength > 0,
  ),
);
assert.ok(markdownChunks.length, 'Expected a bundled Markdown renderer');
assert.ok(
  markdownChunks.every(({ fileName }) => !synchronous.has(fileName)),
  'Markdown must not be in the notification synchronous drawer bundle',
);
console.log('Notification drawer production bundle: Markdown is async-only.');
