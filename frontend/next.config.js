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
  webpack: (config, { isServer }) => {
    // Enable WebAssembly
    config.experiments = {
      ...(config.experiments || {}),
      asyncWebAssembly: true,
      layers: true,
    };

    // Treat .wasm files as async WebAssembly modules
    config.module.rules = config.module.rules || [];
    config.module.rules.push({
      test: /\.wasm$/,
      type: 'webassembly/async',
    });

    // Avoid bundling Node core modules in the client bundle
    if (!isServer) {
      config.resolve.fallback = {
        ...(config.resolve.fallback || {}),
        fs: false,
        net: false,
        tls: false,
        crypto: false,
      };
    }

    return config;
  },
};
// This line integrates the NextIntl library with the Next.js configuration.
// It enhances the Next.js application with internationalization features provided by NextIntl,
// applying the configurations defined in `nextConfig`.
module.exports = withNextIntl(nextConfig);
