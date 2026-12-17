import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const drawer = fileURLToPath(
  new URL(
    '../src/components/molecules/NotificationDrawer.tsx',
    import.meta.url,
  ),
);

// Isolate the drawer's Markdown graph from the other drawer dependencies.
const buildResult = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: true,
    rollupOptions: {
      input: drawer,
      preserveEntrySignatures: 'strict',
      external: (id, importer) =>
        id === 'react' ||
        id.startsWith('react/') ||
        (importer === drawer &&
          id !== 'react-markdown' &&
          !id.startsWith('.') &&
          !id.startsWith('/')),
    },
  },
});

const chunks = (Array.isArray(buildResult) ? buildResult : [buildResult])
  .flatMap((bundle) => bundle.output)
  .filter((output) => output.type === 'chunk');
const entry = chunks.find((chunk) => chunk.isEntry);
assert.ok(entry, 'Expected a notification drawer entry');
const synchronous = new Set([entry.fileName]);
for (const name of synchronous) {
  const chunk = chunks.find(({ fileName }) => fileName === name);
  for (const dependency of chunk?.imports ?? []) synchronous.add(dependency);
}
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
