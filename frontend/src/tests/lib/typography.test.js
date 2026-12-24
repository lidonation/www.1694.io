/** @vitest-environment node */
import { test, expect } from 'vitest';
const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');
const { execFileSync } = require('node:child_process');
const {
  generateTypography,
} = require('../../../scripts/generate-typography.cjs');
const tokens = require('../../../../docs/specs/ui-ux/assets/tokens.json');
const frontend = path.resolve(__dirname, '../../..');

function declarations(node) {
  return Object.fromEntries(
    node.nodes
      .filter((node) => node.type === 'decl')
      .map(({ prop, value }) => [prop, value]),
  );
}

test('committed type utilities are reproducible and match the approved scale snapshot', async () => {
  const css = await generateTypography(tokens);
  expect(
    fs.readFileSync(
      path.join(frontend, 'src/assets/styles/typography.css'),
      'utf8',
    ),
  ).toBe(css);
  expect(css).toMatchSnapshot();
});

test('all nineteen utilities carry their family, weight and responsive scale together', async () => {
  const utilities = new Map();
  postcss
    .parse(await generateTypography(tokens))
    .walkAtRules('utility', (rule) => utilities.set(rule.params, rule));
  expect([...utilities.keys()].sort()).toEqual(
    Object.keys(tokens.type)
      .map((name) => `type-${name}`)
      .sort(),
  );
  for (const [name, token] of Object.entries(tokens.type)) {
    const utility = utilities.get(`type-${name}`);
    const mobile = token.$extensions['io.1694.mobile'];
    const family = token.$value.fontFamily.match(/font\.family\.(\w+)/)[1];
    expect(declarations(utility)).toMatchObject({
      'font-family': `var(--font-family-${family})`,
      'font-size': `${parseFloat(mobile.fontSize) / 16}rem`,
      'line-height': `${parseFloat(mobile.lineHeight) / parseFloat(mobile.fontSize)}`,
      'font-weight': `${token.$value.fontWeight}`,
    });
    const desktop = utility.nodes.find((node) => node.name === 'media');
    if (
      mobile.fontSize !== token.$value.fontSize ||
      mobile.lineHeight !== token.$value.lineHeight
    ) {
      expect(desktop.params).toBe('(min-width: 48rem)');
      expect(declarations(desktop)).toEqual({
        'font-size': `${parseFloat(token.$value.fontSize) / 16}rem`,
        'line-height': `${parseFloat(token.$value.lineHeight) / parseFloat(token.$value.fontSize)}`,
      });
    } else {
      expect(desktop).toBeUndefined();
    }
    const cjk = utility.nodes.find((node) =>
      node.selector?.includes(':lang(ja)'),
    );
    if (name === 'body' || name.startsWith('body-')) {
      expect(declarations(cjk)).toEqual({ 'line-height': '1.7' });
    } else {
      expect(cjk).toBeUndefined();
    }
    if (family === 'mono')
      expect(declarations(utility)['font-variant-numeric']).toBe(
        'tabular-nums',
      );
  }
});

test('a Japanese or Chinese face that never loads does not invalidate its stack', () => {
  const files = ['assets/styles/typography.css', 'components/pulse/pulse.css'];
  for (const file of files) {
    const css = fs.readFileSync(path.join(frontend, 'src', file), 'utf8');
    const faces = css.match(
      /var\(--font-noto-(?:serif|sans)-(?:jp|sc)[^)]*\)/g,
    );
    expect(faces).not.toHaveLength(0);
    for (const face of faces)
      expect(face).toMatch(/, 'Noto (?:Serif|Sans) (?:JP|SC)'\)$/);
  }
});

test('bad family references, weights and dimensions fail instead of generating broken CSS', async () => {
  for (const change of [
    (copy) => {
      copy.type.body.$value.fontFamily = '{font.family.missing}';
    },
    (copy) => {
      copy.type.body.$value.fontSize = '0px';
    },
    (copy) => {
      copy.type.body.$value.fontWeight = 500;
    },
    (copy) => {
      copy.type.body.$extensions['io.1694.mobile'].lineHeight = 'auto';
    },
  ]) {
    const copy = structuredClone(tokens);
    change(copy);
    await expect(generateTypography(copy)).rejects.toThrow();
  }
});

test('Tailwind emits all roles and variants from the real global stylesheet', () => {
  const script = `
    const fs = require('node:fs');
    const postcss = require('postcss');
    const tailwind = require('@tailwindcss/postcss');
    const from = 'src/assets/styles/globals.css';
    const names = ${JSON.stringify(Object.keys(tokens.type).map((name) => `type-${name}`))};
    postcss([tailwind()]).process(fs.readFileSync(from, 'utf8') + '\\n@source inline("' + names.join(' ') + ' tablet:type-title-xl tabular-nums font-primary font-mono");', {from}).then(result => process.stdout.write(result.css));
  `;
  const css = execFileSync(process.execPath, ['-e', script], {
    cwd: frontend,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const selectors = [];
  postcss.parse(css).walkRules((rule) => selectors.push(rule.selector));
  for (const name of Object.keys(tokens.type))
    expect(selectors).toContain(`.type-${name}`);
  expect(selectors).toContain('.tablet\\:type-title-xl');
  expect(css).not.toMatch(/\.type-(?:display|heading-\d)/);
  expect(css).toContain('font-family: var(--font-family-sans)');
  expect(css).toContain('font-variant-numeric: tabular-nums');
});
