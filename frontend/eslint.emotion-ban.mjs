// Release 2.0 styling rule (docs/specs/07-release2-stack-decisions.md):
// no new Emotion styling and no new MUI Lab / MUI X. Style with Tailwind and
// the design tokens; build new UI with ui-sdk.
//
// `legacyFiles` lists files that already used these APIs when the rule was
// introduced. Remove a file from the list when its screen is redesigned.
// Never add to it.
import legacyFiles from './eslint.emotion-legacy.mjs';

const message =
  'Release 2.0 bans new Emotion styling (sx, styled, css, @emotion/*) and new MUI Lab/MUI X. Use Tailwind token utilities and ui-sdk. See docs/specs/07-release2-stack-decisions.md.';

const rules = {
  'no-restricted-imports': [
    'error',
    {
      paths: [
        { name: '@mui/material', importNames: ['styled'], message },
        {
          name: '@mui/material/styles',
          importNames: ['styled', 'keyframes'],
          message,
        },
        { name: '@mui/system', importNames: ['styled', 'keyframes'], message },
        { name: '@mui/lab', message },
      ],
      patterns: [
        { group: ['@emotion/*'], message },
        { group: ['@mui/lab/*', '@mui/x-*'], message },
        { group: ['@mui/material/styles/styled'], message },
      ],
    },
  ],
  'no-restricted-syntax': [
    'error',
    { selector: "JSXAttribute[name.name='sx']", message },
    { selector: "JSXAttribute[name.name='css']", message },
  ],
};

export default [
  { files: ['src/**/*.{js,jsx,ts,tsx}'], ignores: legacyFiles, rules },
];
