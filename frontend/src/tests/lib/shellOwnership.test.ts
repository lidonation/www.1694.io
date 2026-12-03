import { localeRouteRoots } from '../localeRouteRoots';
// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import routes from '../../../cypress/e2e/Shell/routes.json';

const root = resolve(import.meta.dirname, '../../app/[locale]');
const files = localeRouteRoots(resolve(root, '..')).flatMap((directory) =>
  (readdirSync(directory, { recursive: true }) as string[]).map((file) => ({
    directory,
    file,
  })),
);
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');

test('every production page is covered by the shell browser route matrix', () => {
  expect(
    files
      .filter(({ file }) => /(^|\/)page\.tsx$/.test(file))
      .map(({ file }) => file.replace(/\([^/]+\)\//g, ''))
      .sort(),
  ).toEqual(routes);
});

test('only the server locale layout mounts the shell', () => {
  expect(read('layout.jsx')).not.toMatch(/['"]use client['"]/);
  expect(read('layout.jsx').match(/<AppShell>/g)).toHaveLength(1);
  for (const { directory, file } of files.filter(({ file }) =>
    /\.[jt]sx?$/.test(file),
  )) {
    expect(readFileSync(resolve(directory, file), 'utf8'), file).not.toMatch(
      /<(Header|Footer|Background|main)\b/,
    );
  }
});

test('the container and shell have no client directive or page heading', () => {
  for (const file of ['AppShell.tsx', 'Container.tsx']) {
    const source = readFileSync(
      resolve(root, '../../components/layout', file),
      'utf8',
    );
    expect(source).not.toMatch(/['"]use client['"]|<h1\b/);
  }
});
