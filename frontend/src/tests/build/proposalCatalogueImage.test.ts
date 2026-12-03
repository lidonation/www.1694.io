import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const repository = resolve(__dirname, '../../../..');
const catalogue = 'backend/src/funding-groups/data/catalogue.json';

test('the frontend builder provides the proposal catalogue for its TypeScript check', () => {
  const dockerfile = readFileSync(
    resolve(repository, 'frontend/Dockerfile'),
    'utf8',
  );
  const builder = dockerfile
    .split('FROM pnpm AS builder')[1]
    .split('FROM base AS runner')[0];
  const copy = `COPY ${catalogue} /${catalogue}`;
  expect(builder).toContain(copy);
  expect(builder.indexOf(copy)).toBeLessThan(
    builder.indexOf('RUN pnpm run build'),
  );
  expect(() =>
    JSON.parse(readFileSync(resolve(repository, catalogue), 'utf8')),
  ).not.toThrow();
});
