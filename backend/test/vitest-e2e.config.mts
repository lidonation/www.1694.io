import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  root,
  resolve: {
    alias: [{ find: /^src\/(.*)$/, replacement: `${root}src/$1` }],
  },
  test: {
    environment: 'node',
    setupFiles: ['test/typeorm-loader.ts'],
    include: ['test/**/*.e2e-spec.ts'],
  },
});
