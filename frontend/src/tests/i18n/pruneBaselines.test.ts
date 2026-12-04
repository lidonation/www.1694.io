import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { locales } from '@/constants/locales';
import { pruneBaselines } from '../../../scripts/prune-baselines.mjs';

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});
const translatedLocales = locales.variants.filter((locale) => locale !== 'en');
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'catalog-prune-'));
  directories.push(directory);
  mkdirSync(join(directory, 'glossary'));
  const writeJson = (name: string, value: object) =>
    writeFileSync(join(directory, name), `${JSON.stringify(value, null, 2)}\n`);
  writeJson('en.json', {
    shell: {
      pulse: 'Pulse',
      remaining: 'Remaining',
      aligned: 'Votes',
      drift: 'Votes',
      new: 'New',
    },
  });
  for (const locale of translatedLocales) {
    writeJson(`${locale}.json`, {
      shell: {
        pulse: 'msisimko',
        remaining: 'Remaining',
        aligned: 'Kura',
        drift: 'Wrong',
        new: 'New',
      },
    });
    writeFileSync(
      join(directory, 'glossary', `${locale}.csv`),
      'source,target,explanation\nVotes,Kura,Votes cast.\n',
    );
  }
  writeJson(
    'known-english.json',
    Object.fromEntries(
      translatedLocales.map((locale) => [
        locale,
        ['shell.pulse', 'shell.remaining', 'shell.removed'],
      ]),
    ),
  );
  writeJson(
    'known-glossary-drift.json',
    Object.fromEntries(
      translatedLocales.map((locale) => [
        locale,
        ['shell.aligned', 'shell.drift', 'shell.removed'],
      ]),
    ),
  );
  return { directory, writeJson };
}
function snapshot(directory: string) {
  return Object.fromEntries(
    readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => {
        const path = join(file.parentPath, file.name);
        return [path, readFileSync(path, 'utf8')];
      }),
  );
}

test('pruning removes exactly stale debt, never adds untracked keys, preserves locales and is byte-idempotent', () => {
  const { directory } = fixture();
  const before = snapshot(directory);
  pruneBaselines(directory);
  for (const [name, keys] of [
    ['known-english.json', ['shell.remaining']],
    ['known-glossary-drift.json', ['shell.drift']],
  ] as const) {
    const expected = Object.fromEntries(
      translatedLocales.map((locale) => [locale, keys]),
    );
    expect(readFileSync(join(directory, name), 'utf8')).toBe(
      `${JSON.stringify(expected, null, 2)}\n`,
    );
  }
  for (const [path, contents] of Object.entries(before)) {
    if (
      !path.endsWith('known-english.json') &&
      !path.endsWith('known-glossary-drift.json')
    )
      expect(readFileSync(path, 'utf8')).toBe(contents);
  }
  const once = snapshot(directory);
  pruneBaselines(directory);
  expect(snapshot(directory)).toEqual(once);
});

test('empty baselines remain present and empty', () => {
  const { directory, writeJson } = fixture();
  const empty = Object.fromEntries(
    translatedLocales.map((locale) => [locale, []]),
  );
  for (const name of ['known-english.json', 'known-glossary-drift.json'])
    writeJson(name, empty);
  const before = snapshot(directory);
  pruneBaselines(directory);
  expect(snapshot(directory)).toEqual(before);
});

test('invalid input fails before either baseline is written', () => {
  const { directory } = fixture();
  writeFileSync(join(directory, 'glossary', 'vi.csv'), 'broken');
  const before = snapshot(directory);
  expect(() => pruneBaselines(directory)).toThrow();
  expect(snapshot(directory)).toEqual(before);
});

test.each([
  { de: [] },
  Object.fromEntries(translatedLocales.map((locale) => [locale, ['z', 'a']])),
  Object.fromEntries(translatedLocales.map((locale) => [locale, ['a', 'a']])),
  Object.fromEntries(translatedLocales.map((locale) => [locale, [1]])),
])('invalid baseline shape is rejected before writing: %j', (baseline) => {
  const { directory, writeJson } = fixture();
  writeJson('known-glossary-drift.json', baseline);
  const before = snapshot(directory);
  expect(() => pruneBaselines(directory)).toThrow(/expected/);
  expect(snapshot(directory)).toEqual(before);
});

test('an explicitly inventoried unchanged protocol label survives pruning', () => {
  const { directory, writeJson } = fixture();
  writeJson('en.json', {
    analytics: { chart: { epoch: 'Epoch', reading: '{value}' } },
  });
  for (const locale of translatedLocales)
    writeJson(`${locale}.json`, {
      analytics: { chart: { epoch: 'Epoch', reading: '{value}' } },
    });
  writeJson(
    'known-english.json',
    Object.fromEntries(
      translatedLocales.map((locale) => [
        locale,
        ['analytics.chart.epoch', 'analytics.chart.reading'],
      ]),
    ),
  );
  pruneBaselines(directory);
  expect(
    JSON.parse(readFileSync(join(directory, 'known-english.json'), 'utf8')).sw,
  ).toEqual(['analytics.chart.epoch', 'analytics.chart.reading']);
});
