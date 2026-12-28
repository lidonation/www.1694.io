import { fileURLToPath } from 'node:url';
import { transformWithOxc, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const fromRoot = (path: string) =>
  fileURLToPath(new URL(path, import.meta.url));

// Next compiles JSX in plain .js files; Vite only does so for .jsx/.tsx.
const jsxInJs: Plugin = {
  name: 'jsx-in-js',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/src\/.+\.js$/.test(id)) return null;
    return transformWithOxc(code, id, {
      lang: 'jsx',
      jsx: { runtime: 'automatic' },
    });
  },
};

export default defineConfig({
  plugins: [jsxInJs],
  resolve: {
    alias: [
      // Every route is in the App Router; the plain entry is the Pages version.
      {
        find: /^next\/dynamic$/,
        replacement: fromRoot(
          './node_modules/next/dist/shared/lib/app-dynamic.js',
        ),
      },
      { find: /^@\/(.*)$/, replacement: `${fromRoot('./src')}/$1` },
      // packages/ has no node_modules; tsconfig.json has the same alias.
      { find: /^zod$/, replacement: fromRoot('./node_modules/zod') },
      {
        find: /^.+\.svg$/,
        replacement: fromRoot('./src/tests/__mocks__/fileMock.ts'),
      },
    ],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/**/*.{test,spec}.{js,jsx,ts,tsx}'],
    css: false,
    // In CI this is a project variable. A test that needs a token sets its own.
    env: { WEBMCP_ORIGIN_TRIAL_TOKEN: '' },
    server: {
      deps: {
        // Its ESM build imports `next/navigation` without an extension, which
        // only a bundler resolves; Node's ESM loader does not.
        inline: ['next-intl'],
      },
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx,ts,tsx}'],
    },
  },
});
