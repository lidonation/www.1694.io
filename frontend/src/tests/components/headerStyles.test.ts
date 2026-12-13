import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { expect, test } from 'vitest';

const sheet = postcss.parse(
  readFileSync('src/assets/styles/globals.css', 'utf8'),
);

test('header hit targets share a valid rule, separate from the role animation', () => {
  const rules: string[] = [];
  sheet.walkRules((rule) => {
    rules.push(rule.selector);
  });
  expect(rules).toContain('.header-actions .size-10,\n.header-icon-button');
  const motion: string[] = [];
  sheet.walkAtRules('media', (rule) => {
    motion.push(rule.params);
  });
  expect(motion).toContain('(prefers-reduced-motion: no-preference)');
});
