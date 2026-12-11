import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const result = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: true,
    lib: {
      entry: fileURLToPath(
        new URL('../src/components/ui/Icon.tsx', import.meta.url),
      ),
      formats: ['es'],
    },
    rollupOptions: {
      external: ['react', 'react/jsx-runtime'],
    },
  },
});

const chunks = (Array.isArray(result) ? result : [result]).flatMap((bundle) =>
  bundle.output.filter((output) => output.type === 'chunk'),
);
const includedIcons = chunks.flatMap((chunk) =>
  Object.entries(chunk.modules)
    .filter(
      ([id, module]) =>
        id.includes('/lucide-react/dist/esm/icons/') &&
        module.renderedLength > 0,
    )
    .map(([id]) => id.split('/').at(-1)),
);

assert.deepEqual(
  includedIcons.sort(),
  [
    'bell.mjs',
    'house.mjs',
    'languages.mjs',
    'menu.mjs',
    'monitor.mjs',
    'moon.mjs',
    'sun.mjs',
    'wallet.mjs',
    'arrow-down.mjs',
    'arrow-left-right.mjs',
    'arrow-right.mjs',
    'arrow-up.mjs',
    'arrow-up-right.mjs',
    'check.mjs',
    'copy.mjs',
    'chevron-down.mjs',
    'chevron-left.mjs',
    'chevron-right.mjs',
    'circle.mjs',
    'circle-exclamation-point.mjs',
    'circle-check.mjs',
    'circle-x.mjs',
    'heart.mjs',
    'image.mjs',
    'info.mjs',
    'loader-circle.mjs',
    'lock-keyhole.mjs',
    'message-circle.mjs',
    'rocket.mjs',
    'search.mjs',
    'thumbs-down.mjs',
    'thumbs-up.mjs',
    'settings.mjs',
    'triangle-exclamation-point.mjs',
    'users.mjs',
    'x.mjs',
  ].sort(),
  'The production bundle must contain only the registered Lucide icons',
);
console.log(
  `Icon production bundle: ${includedIcons.length} named icons; ${chunks.reduce((sum, chunk) => sum + Buffer.byteLength(chunk.code), 0)} bytes (React external).`,
);
