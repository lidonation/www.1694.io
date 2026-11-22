const withNextIntl = require('next-intl/plugin')();
const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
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
module.exports = withNextIntl(nextConfig);
