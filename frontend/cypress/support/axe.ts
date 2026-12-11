/** Whole-page automated WCAG 2.0-2.2 level A/AA scan used by acceptance specs. */
export const wcagAaScan = {
  runOnly: {
    type: 'tag' as const,
    values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
  },
};
