import assert from 'node:assert/strict';
import { build } from 'vite';

/**
 * Bundles one module for production, in memory. `synchronous` holds the file
 * names of the chunks that load with it; the others load on demand.
 */
export async function bundleChunks({ input, external, resolve }) {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    resolve,
    build: {
      write: false,
      minify: true,
      rollupOptions: { input, external, preserveEntrySignatures: 'strict' },
    },
  });
  const chunks = (Array.isArray(result) ? result : [result])
    .flatMap((bundle) => bundle.output)
    .filter((output) => output.type === 'chunk');
  const entry = chunks.find((chunk) => chunk.isEntry);
  assert.ok(entry, `Expected an entry chunk for ${input}`);
  const synchronous = new Set([entry.fileName]);
  for (const name of synchronous) {
    const chunk = chunks.find(({ fileName }) => fileName === name);
    for (const dependency of chunk?.imports ?? []) synchronous.add(dependency);
  }
  return { chunks, synchronous };
}
