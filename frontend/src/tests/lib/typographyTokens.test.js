/** @vitest-environment node */
import { test, expect } from 'vitest';
const tokens = require('../../../../docs/specs/ui-ux/assets/tokens.json');

const roles = [
  'title-2xl',
  'title-xl',
  'title-lg',
  'title-md',
  'title-sm',
  'body-large',
  'body',
  'body-small',
  'label',
  'caption',
  'mono',
  'body-strong',
  'caption-strong',
  'mono-large',
  'mono-small',
  'title-xl-mono',
  'prose-h4',
  'prose-h5',
  'prose-h6',
];

test('the public scale has nineteen roles, with title names independent of heading levels', () => {
  expect(Object.keys(tokens.type).sort()).toEqual([...roles].sort());
  for (const name of roles.filter((name) => name.startsWith('title-'))) {
    expect(tokens.type[name].$description).not.toMatch(
      /page|section|heading|display/i,
    );
  }
});

test('mono title and user-content heading sizes follow the approved contract', () => {
  const { 'title-xl': title, 'title-xl-mono': mono } = tokens.type;
  expect(mono.$value).toEqual({
    ...title.$value,
    fontFamily: '{font.family.mono}',
    fontWeight: 400,
  });
  expect(mono.$extensions).toEqual(title.$extensions);
  for (const [name, fontSize, lineHeight] of [
    ['prose-h4', '18px', '26px'],
    ['prose-h5', '16px', '24px'],
    ['prose-h6', '14px', '20px'],
  ]) {
    expect(tokens.type[name].$value).toEqual({
      fontFamily: '{font.family.sans}',
      fontWeight: 600,
      fontSize,
      lineHeight,
    });
  }
});
