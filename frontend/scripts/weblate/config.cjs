const path = require('node:path');
module.exports = function configureCapture(config) {
  config.pageExtensions.push('capture.ts', 'capture.tsx');
  config.experimental = { ...config.experimental, cpus: 6 };
  config.webpack = (webpackConfig) => {
    const original = require.resolve('use-intl/format-message', {
      paths: [path.dirname(require.resolve('next-intl'))],
    });
    webpackConfig.resolve.alias['weblate-original-formatter'] = original;
    webpackConfig.resolve.alias['use-intl/format-message$'] = path.resolve(
      __dirname,
      '../../src/capture/format-message.mjs',
    );
    return webpackConfig;
  };
  return config;
};
