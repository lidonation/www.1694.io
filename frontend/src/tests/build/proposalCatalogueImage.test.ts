import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const repository = resolve(__dirname, '../../../..');
const catalogues = [
  'backend/src/funding-groups/data/catalogue.json',
  'backend/src/funding-groups/data/catalogue-v2.json',
];

test.each(catalogues)(
  'the frontend builder provides %s for its TypeScript check',
  (catalogue) => {
    const dockerfile = readFileSync(
      resolve(repository, 'frontend/Dockerfile'),
      'utf8',
    );
    const inputs = dockerfile
      .split('FROM dependencies AS build-inputs')[1]
      .split('FROM build-inputs AS builder-turbopack')[0];
    const copy = `COPY ${catalogue} /${catalogue}`;
    expect(inputs).toContain(copy);
    expect(dockerfile).toContain('FROM build-inputs AS builder\n');
    expect(() =>
      JSON.parse(readFileSync(resolve(repository, catalogue), 'utf8')),
    ).not.toThrow();
  },
);
