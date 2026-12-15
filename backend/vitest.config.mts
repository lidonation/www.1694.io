import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^src\/(.*)$/, replacement: `${src}/$1` }],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.spec.{ts,mts}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,js}'],
      reportsDirectory: 'coverage',
    },
  },
});
