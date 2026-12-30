import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import postcss, { type Root } from 'postcss';
import { expect, test } from 'vitest';

const frontend = resolve(__dirname, '../../../..');
const load = createRequire(__filename);
const scope = load(join(frontend, 'scripts/scope-scalar-styles.cjs'));
const scalarFile = join(
  frontend,
  'node_modules/@scalar/api-reference/dist/style.css',
);
const scalar = postcss.parse(readFileSync(scalarFile, 'utf8'), {
  from: scalarFile,
});
const theme = postcss.parse(
  readFileSync(
    join(frontend, 'src/components/apiDocs/scalar-theme.css'),
    'utf8',
  ),
);
const scoped = async (css: string, from: string) =>
  postcss([scope()]).process(css, { from });
const variables = (root: Root, selector: RegExp) => {
  const found = new Set<string>();
  root.walkDecls(/^--scalar-/, ({ prop, parent }) => {
    if (
      parent?.type === 'rule' &&
      selector.test((parent as postcss.Rule).selector)
    )
      found.add(prop);
  });
  return found;
};

test('no fixed colour is in the mapping: every colour comes from a token', () => {
  const tokens = readFileSync(
    join(frontend, 'src/assets/styles/tokens.css'),
    'utf8',
  );
  theme.walkDecls(/^--scalar-/, ({ prop, value }) => {
    expect(value, prop).not.toMatch(
      /#[\da-f]{3,8}\b|\b(rgb|hsl|oklch|white|black)\b/i,
    );
    for (const [, token] of value.matchAll(/var\((--[\w-]+)\)/g))
      if (!token.startsWith('--font-family'))
        expect(tokens, prop).toContain(`${token}:`);
  });
});

test('every colour Scalar sets for one theme is mapped', () => {
  // They only brighten or dim, or follow the colour of the text.
  const allowed =
    /-brightness$|^--scalar-text-decoration-color(-hover)?$|^--scalar-card-surface-shadow$/;
  const mapped = variables(theme, /^\.scalar-app/);
  const own = [...variables(scalar, /^\.(light|dark)-mode\b/)];
  expect(own.length).toBeGreaterThan(40);
  expect(
    own.filter((name) => !mapped.has(name) && !allowed.test(name)),
  ).toEqual([]);
});

test('Scalar sets nothing on the rest of the page', async () => {
  const { root } = await scoped(scalar.toString(), scalarFile);
  const loose: string[] = [];
  (root as Root).walkRules((rule) => {
    for (let node = rule.parent; node; node = node.parent as typeof rule.parent)
      if (
        node?.type === 'atrule' &&
        ((node as postcss.AtRule).name.endsWith('keyframes') ||
          (node as postcss.AtRule).params === 'properties')
      )
        return;
    for (const selector of rule.selectors) {
      // A class or attribute of Scalar's must be in it, before our exception.
      const own = selector.replaceAll(
        /:where\(:not\(\[data-site-panel\].*?\)\)/g,
        '',
      );
      if (!/[.[]/.test(own)) loose.push(selector);
    }
  });
  expect(loose).toEqual([]);
});

test('Scalar’s rules stop at our own parts', async () => {
  const outside = ':where(:not([data-site-panel], [data-site-panel] *))';
  const { css } = await scoped(
    ':where(.scalar-app) button, .scalar-app .a:hover::before {} :root {--x: 1} body.scalar-app {margin: 0} @keyframes spin { to {top: 0} }',
    scalarFile,
  );
  expect(css).toBe(
    `:where(.scalar-app) button${outside}, .scalar-app .a:hover${outside}::before {} .scalar-app {--x: 1} @keyframes spin { to {top: 0} }`,
  );
});

test('our own stylesheets are left alone', async () => {
  const css = ':root {--x: 1} .a .b {top: 0}';
  expect((await scoped(css, '/app/src/globals.css')).css).toBe(css);
});
