const { readdirSync } = require('node:fs');
const path = require('node:path');
const withNextIntl = require('next-intl/plugin')();
// Folders whose addresses only ever name a file: build output and `public/*`.
const assetFolders = [
  '_next/static',
  ...readdirSync(path.join(__dirname, 'public'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name),
];
const nextConfig = {
  output: 'standalone',
  // The Turbopack resolver must see the sibling backend and CMS contracts.
  // Keep the existing standalone layout on the Webpack path.
  ...(process.env.FRONTEND_TURBOPACK === '1'
    ? { turbopack: { root: path.resolve(__dirname, '..') } }
    : {}),
  // Next 16.5.3's vendored Pages contexts load this runtime at request time,
  // but the standalone trace omits it. Include the real package path.
  outputFileTracingIncludes: {
    '/*': [
      path.relative(
        __dirname,
        require.resolve('next/dist/compiled/next-server/pages.runtime.prod.js'),
      ),
    ],
  },
  // Preserve Flight headers so the proxy distinguishes refreshes from documents.
  skipProxyUrlNormalize: true,
  // `*.dev.tsx` routes, like /dev/components, are left out of production builds.
  pageExtensions: [
    'tsx',
    'ts',
    'jsx',
    'js',
    ...(process.env.NODE_ENV === 'production' ? [] : ['dev.tsx']),
  ],
  reactStrictMode: true,
  // Runs only when no file matches, and before `[locale]/[...rest]`.
  async rewrites() {
    return {
      // Before the file in `public`: the route fills in the release (#895).
      beforeFiles: [
        { source: '/push-worker.js', destination: '/api/push-worker' },
      ],
      afterFiles: assetFolders.map((folder) => ({
        source: `/${folder}/:path*`,
        destination: '/api/missing-asset',
      })),
    };
  },
  // test_frontend runs `pnpm typecheck` (same tsconfig) as a required job, so
  // the image build skips its duplicate ~4 minute type check.
  typescript: { ignoreBuildErrors: true },
  serverExternalPackages: [
    '@tailwindcss/postcss',
    'tailwindcss',
    'lightningcss',
    '@tailwindcss/node',
  ],
};
// This line integrates the NextIntl library with the Next.js configuration.
// It enhances the Next.js application with internationalization features provided by NextIntl,
// applying the configurations defined in `nextConfig`.
module.exports = withNextIntl(
  process.env.WEBLATE_CAPTURE === '1'
    ? require('./scripts/weblate/config.cjs')(nextConfig)
    : nextConfig,
);
