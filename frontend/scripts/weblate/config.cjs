const path = require('node:path');
// Returns a capture-only copy; the shared config and any existing webpack hook stay intact.
module.exports = function configureCapture(config) {
  const previous = config.webpack;
  return {
    ...config,
    pageExtensions: [...config.pageExtensions, 'capture.ts', 'capture.tsx'],
    experimental: { ...config.experimental, cpus: 6 },
    webpack(webpackConfig, options) {
      const result = previous
        ? previous(webpackConfig, options)
        : webpackConfig;
      const original = require.resolve('use-intl/format-message', {
        paths: [path.dirname(require.resolve('next-intl'))],
      });
      result.resolve.alias['weblate-original-formatter'] = original;
      result.resolve.alias['use-intl/format-message$'] = path.resolve(
        __dirname,
        '../../src/capture/format-message.mjs',
      );
      return result;
    },
  };
};
