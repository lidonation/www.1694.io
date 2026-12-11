// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { expect, test } from 'vitest';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(resolve(dir, entry.name))
      : /\.[jt]sx?$/.test(entry.name)
        ? [resolve(dir, entry.name)]
        : [],
  );
}
test('only the handoff builder owns explorer and GovTool destinations', () => {
  const root = resolve('src');
  const offenders = sources(root)
    .filter(
      (path) => !path.includes('/tests/') && !path.includes('/lib/external/'),
    )
    .flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      return /urls\s*(?:\?\.)?\s*\.\s*(?:cexplorerUrl|govToolUrl|adaStatUrl)|https?:\/\/(?:preview\.)?(?:cardanoscan\.io|cexplorer\.io|adastat\.net|gov\.tools)|NEXT_PUBLIC_BASE_URL_(?:GOVTOOL(?!_API)|EXPLORER|ADASTAT)/.test(
        text,
      )
        ? [relative(root, path)]
        : [];
    });
  expect(offenders).toEqual([]);
});
