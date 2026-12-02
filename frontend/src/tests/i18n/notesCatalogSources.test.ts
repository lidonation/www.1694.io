// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
const root = resolve(__dirname, '../..');
test('production Notes sources cannot shadow the selected catalog with English-only files or language attributes', () => {
  const offenders = readdirSync(root, { recursive: true })
    .filter(
      (file) =>
        typeof file === 'string' &&
        /\.[jt]sx?$/.test(file) &&
        !file.startsWith('tests/') &&
        !file.includes('/dev/'),
    )
    .filter((file) => {
      const source = readFileSync(resolve(root, file.toString()), 'utf8');
      return (
        /messages\/(?:profile-notes|note-composer|note-detail|note-draft|note-delete|note-responses)\.en\.json/.test(
          source,
        ) ||
        ((file.toString().startsWith('components/dreps/notes/') ||
          file.toString().includes('/workflow/notes/')) &&
          /lang="en"/.test(source))
      );
    });
  expect(offenders).toEqual([]);
});
