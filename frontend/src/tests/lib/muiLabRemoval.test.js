import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

// Built from parts so this file does not match its own source-tree scan.
const labPackage = ['@mui', 'lab'].join('/');

describe('MUI Lab removal', () => {
  it('keeps Lab out of every dependency section and the lockfile', () => {
    const manifest = JSON.parse(read('package.json'));
    for (const section of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      expect(manifest[section] ?? {}).not.toHaveProperty(labPackage);
    }
    expect(read('pnpm-lock.yaml')).not.toContain(labPackage);
  });

  it('keeps Lab imports out of the source tree, including legacy files', () => {
    const files = fs.globSync('src/**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}');
    const remaining = files.filter((file) =>
      /['"]@mui\/lab(?:\/[^'"]*)?['"]/.test(read(file)),
    );
    expect(remaining).toEqual([]);
  });
});
