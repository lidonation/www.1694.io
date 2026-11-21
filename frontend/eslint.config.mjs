import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-plugin-prettier/recommended';
import emotionBan from './eslint.emotion-ban.mjs';

export default defineConfig([
  ...nextVitals,
  prettier,
  {
    // Same files as Next's preset, which is where the react plugins are defined
    // (scripts/*.cjs are linted without them).
    files: ['**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
    rules: {
      'react-hooks/rules-of-hooks': 'warn',
      'react/no-unescaped-entities': 'warn',
      'react/no-children-prop': 'warn',
      'react/display-name': 'warn',
    },
  },
  ...emotionBan,
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'coverage/**',
    'next-env.d.ts',
  ]),
]);
