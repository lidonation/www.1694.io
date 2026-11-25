/** @vitest-environment node */
import { test, expect } from 'vitest';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const postcss = require('postcss');
const { generateTokens } = require('../../../scripts/generate-tokens.cjs');
const tokens = require('../../../../docs/specs/ui-ux/assets/tokens.json');
const styles = path.resolve(__dirname, '../../../src/assets/styles');
const output = path.join(styles, 'tokens.css');

// @tailwindcss/node registers Node module hooks, so compile in a plain Node
// process, outside the test runner's module loader, exactly as the build does.
function compileTailwind(css, base, from) {
  const script = `
    const postcss = require('postcss');
    const tailwind = require('@tailwindcss/postcss');
    let input = '';
    process.stdin.on('data', (chunk) => (input += chunk));
    process.stdin.on('end', async () => {
      const result = await postcss([tailwind({ base: process.argv[1] })]).process(
        input,
        { from: process.argv[2] },
      );
      process.stdout.write(result.css);
    });
  `;
  return execFileSync(process.execPath, ['-e', script, base, from], {
    cwd: base,
    input: css,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

const lightScope = ":root,\n[data-theme='light']";

function declarations(css, selector) {
  const values = {};
  postcss.parse(css).walkRules(selector, (rule) => {
    rule.walkDecls((decl) => (values[decl.prop] = decl.value));
  });
  return values;
}

test('committed CSS is exactly reproducible from the token source', () => {
  expect(fs.readFileSync(output, 'utf8')).toBe(generateTokens(tokens));
});

test('every role has both modes, including the alpha roles', () => {
  const css = generateTokens(tokens);
  const light = declarations(css, lightScope);
  const dark = declarations(css, "[data-theme='dark']");
  for (const [role, token] of Object.entries(tokens.color)) {
    const modes = token.$extensions['io.1694.mode'];
    expect(Object.keys(modes).sort()).toEqual(['dark', 'light']);
    for (const [mode, values] of [
      ['light', light],
      ['dark', dark],
    ]) {
      expect(values[`--${role}`]).toBeDefined();
      expect(values[`--${role}`]).toContain(modes[mode].toLowerCase());
    }
  }
  expect(light['--overlay-scrim']).toBe(
    'color-mix(in srgb, #000000 55%, transparent)',
  );
  expect(dark['--state-hover']).toBe(
    'color-mix(in srgb, #8fb0ff 12%, transparent)',
  );
});

test('rejects missing modes and dangling legacy aliases instead of writing broken CSS', () => {
  const invalid = JSON.parse(JSON.stringify(tokens));
  delete invalid.color['surface-page'].$extensions['io.1694.mode'].dark;
  expect(() => generateTokens(invalid)).toThrow(/surface-page.*dark/);
  invalid.color = tokens.color;
  invalid.legacyColor.titles = '{color.missing}';
  expect(() => generateTokens(invalid)).toThrow(/titles/);
  const badOpacity = JSON.parse(JSON.stringify(tokens));
  badOpacity.color['overlay-scrim'].$extensions['io.1694.opacity'] = 1.5;
  expect(() => generateTokens(badOpacity)).toThrow(
    /^overlay-scrim: invalid opacity$/,
  );
});

test('retains every pre-redesign custom color name with a resolving role alias', () => {
  const legacy = [
    ...[
      'primary',
      'secondary',
      'destructive',
      'complementary',
      'general',
    ].flatMap((family) =>
      [100, 200, 300, 400, 500].map((step) => `${family}-${step}`),
    ),
    ...[200, 300, 400, 500].map((step) => `extra-${step}`),
    'bar',
    'bar_back',
    'shadow_1',
    'shadow_2',
    'stroke',
    'menu_select',
    'active',
    'titles',
    'extra_red',
    'extra_yellow',
    'extra_gray',
    'success',
  ];
  expect(Object.keys(tokens.legacyColor).sort()).toEqual(legacy.sort());
  const css = generateTokens(tokens);
  const values = declarations(css, lightScope);
  const theme = postcss.parse(css).nodes.find((node) => node.name === 'theme');
  const aliases = Object.fromEntries(
    theme.nodes.map((node) => [node.prop, node.value]),
  );
  for (const name of legacy) {
    const role = tokens.legacyColor[name].match(/^\{color\.(.+)\}$/)[1];
    expect(aliases[`--color-${name}`]).toBe(`var(--${role})`);
    expect(values[`--${role}`]).toBeDefined();
  }
});

test('exposes every design spacing and radius step without replacing Tailwind defaults', () => {
  const theme = postcss
    .parse(generateTokens(tokens))
    .nodes.find((node) => node.name === 'theme');
  const values = Object.fromEntries(
    theme.nodes.map((node) => [node.prop, node.value]),
  );
  for (const [step, token] of Object.entries(tokens.space)) {
    expect(values[`--spacing-space-${step}`]).toBe(token.$value);
    expect(values[`--spacing-${step}`]).toBeUndefined();
  }
  for (const [name, token] of Object.entries(tokens.radius)) {
    expect(values[`--radius-${name}`]).toBe(token.$value);
  }
  expect(values['--breakpoint-mobile']).toBe('23.4375rem');
  expect(values['--breakpoint-tablet']).toBe('48rem');
  expect(values['--breakpoint-shell']).toBe('64rem');
  expect(values['--breakpoint-desktop']).toBe('80rem');
  expect(values['--container-content']).toBe('1200px');
});

test('existing legacy badge text remains readable on its paired background in both modes', () => {
  const luminance = (hex) => {
    const channels = hex
      .slice(1)
      .match(/../g)
      .map((v) => parseInt(v, 16) / 255);
    const linear = channels.map((v) =>
      v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
    );
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const color = (name, mode) => {
    const role = tokens.legacyColor[name].match(/^\{color\.(.+)\}$/)[1];
    return tokens.color[role].$extensions['io.1694.mode'][mode];
  };
  // These pairs are used by existing governance-action and vote badges.
  for (const [background, text] of [
    ['complementary-100', 'complementary-400'],
    ['primary-100', 'primary-400'],
    ['secondary-100', 'secondary-400'],
    ['destructive-100', 'destructive-500'],
  ]) {
    for (const mode of ['light', 'dark']) {
      const levels = [
        luminance(color(background, mode)),
        luminance(color(text, mode)),
      ];
      const ratio = (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05);
      expect({ background, text, mode, readable: ratio >= 4.5 }).toEqual({
        background,
        text,
        mode,
        readable: true,
      });
    }
  }
});

test('Tailwind compiles semantic utilities, theme-local aliases and non-breaking layout steps', () => {
  const candidates = [
    'bg-surface-raised',
    'text-text-secondary',
    'bg-primary-300',
    'bg-overlay-scrim',
    'p-space-5',
    'p-5',
    'rounded-medium',
    'max-w-content',
    'tablet:block',
    'shell:flex',
  ];
  const css = `@import 'tailwindcss';\n${generateTokens(tokens)}\n@source inline("${candidates.join(' ')}");`;
  const compiled = compileTailwind(
    css,
    path.resolve(__dirname, '../../..'),
    path.join(styles, 'test.css'),
  );
  const emitted = declarations(compiled, ':root, :host');
  for (const [name, reference] of Object.entries(tokens.legacyColor)) {
    const role = reference.match(/^\{color\.(.+)\}$/)[1];
    expect(emitted[`--color-${name}`]).toBe(`var(--${role})`);
  }
  expect(declarations(compiled, '.bg-surface-raised')['background-color']).toBe(
    'var(--surface-raised)',
  );
  expect(declarations(compiled, '.bg-primary-300')['background-color']).toBe(
    'var(--action-primary)',
  );
  expect(declarations(compiled, '.text-text-secondary').color).toBe(
    'var(--text-secondary)',
  );
  expect(declarations(compiled, '.p-space-5').padding).toBe('24px');
  expect(declarations(compiled, '.p-5').padding).toBe(
    'calc(var(--spacing) * 5)',
  );
  expect(declarations(compiled, '.rounded-medium')['border-radius']).toBe(
    '8px',
  );
  expect(declarations(compiled, '.max-w-content')['max-width']).toBe('1200px');
  expect(compiled).toContain('(width >= 48rem)');
  expect(compiled).toContain('(width >= 64rem)');
  const globals = fs.readFileSync(path.join(styles, 'globals.css'), 'utf8');
  expect(globals).toContain("@import './tokens.css'");
  expect(globals.match(/body\s*\{([^}]+)\}/)[1]).toContain('bg-surface-page');
  expect(globals.match(/body\s*\{([^}]+)\}/)[1]).not.toMatch(
    /gradient|bg-linear/,
  );
}, 30000);

test('an explicitly light subtree restores the light roles inside a dark page', () => {
  const css = generateTokens(tokens);
  const rules = [];
  postcss.parse(css).walkRules((rule) => rules.push(rule.selectors));
  expect(rules).toContainEqual([':root', "[data-theme='light']"]);
  const light = declarations(css, lightScope);
  for (const [role, token] of Object.entries(tokens.color)) {
    expect(light[`--${role}`]).toContain(
      token.$extensions['io.1694.mode'].light.toLowerCase(),
    );
  }
});

test('exports the decided wide grid and content cap', () => {
  expect(tokens.breakpoint.wide.$value).toBe('1536px');
  expect(tokens.breakpoint.wide.$extensions['io.1694.grid']).toEqual({
    columns: 12,
    margin: '48px',
    gutter: '24px',
  });
  expect(tokens.layout['content-wide'].$value).toBe('1440px');
  expect(generateTokens(tokens)).toContain('--breakpoint-wide: 96rem;');
  expect(generateTokens(tokens)).toContain('--container-content-wide: 1440px;');
});
