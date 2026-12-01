import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const locales = ['en', 'de', 'ja', 'sw', 'vi', 'zh'];
const impact = (locale: string) =>
  JSON.parse(
    readFileSync(join(__dirname, '../../messages', `${locale}.json`), 'utf8'),
  ).impact as Record<string, string>;

test.each(locales)(
  '%s quotes the automatic option inside its own catalog, not in code',
  (locale) => {
    const line = impact(locale).automaticPeriodLine;
    expect(line).toContain('{name}');
    expect(line).toContain('{period}');
  },
);
test('component does not hard-code English quotation marks', () => {
  const source = readFileSync(
    join(__dirname, '../components/voters/ImpactVoteCard.tsx'),
    'utf8',
  );
  expect(source).not.toMatch(/[“”]/);
});
