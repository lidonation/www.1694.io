const withNextIntl = require('next-intl/plugin')();
const nextConfig = {
  output: 'standalone',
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
