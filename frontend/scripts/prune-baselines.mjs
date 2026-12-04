import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { locales } from '../src/constants/locales.ts';
import {
  catalogLeaves,
  glossaryDrift,
  parseGlossary,
} from '../src/tests/i18n/catalogGuards.ts';

const translatedLocales = locales.variants.filter((locale) => locale !== 'en');

export function pruneBaselines(
  directory = fileURLToPath(new URL('../messages/', import.meta.url)),
) {
  const read = (name) => readFileSync(resolve(directory, name), 'utf8');
  const source = catalogLeaves(JSON.parse(read('en.json')));
  const actual = Object.fromEntries(
    translatedLocales.map((locale) => {
      const translated = catalogLeaves(JSON.parse(read(`${locale}.json`)));
      const glossary = parseGlossary(read(`glossary/${locale}.csv`));
      return [
        locale,
        {
          english: Object.keys(source).filter(
            (key) => source[key] === translated[key],
          ),
          glossary: glossaryDrift(source, translated, glossary),
        },
      ];
    }),
  );
  // Read and compute both files before writing: invalid inputs must not partly prune.
  const plans = [
    ['known-english.json', 'english'],
    ['known-glossary-drift.json', 'glossary'],
  ].map(([name, kind]) => {
    const before = read(name);
    const baseline = JSON.parse(before);
    if (
      JSON.stringify(Object.keys(baseline).sort()) !==
      JSON.stringify([...translatedLocales].sort())
    ) {
      throw new Error(
        `${name}: expected exactly the translated locale sets ${translatedLocales.join(', ')}`,
      );
    }
    let removed = 0;
    const pruned = Object.fromEntries(
      translatedLocales.map((locale) => {
        const keys = baseline[locale];
        if (
          !Array.isArray(keys) ||
          keys.some((key) => typeof key !== 'string') ||
          JSON.stringify(keys) !== JSON.stringify([...new Set(keys)].sort())
        ) {
          throw new Error(
            `${name}:${locale}: expected sorted unique string keys`,
          );
        }
        const debt = new Set(actual[locale][kind]);
        const retained = keys.filter((key) => debt.has(key));
        removed += keys.length - retained.length;
        return [locale, retained];
      }),
    );
    return {
      name,
      before,
      after: `${JSON.stringify(pruned, null, 2)}\n`,
      removed,
    };
  });
  for (const { name, before, after } of plans) {
    if (before !== after) writeFileSync(resolve(directory, name), after);
  }
  return Object.fromEntries(plans.map(({ name, removed }) => [name, removed]));
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const removed = pruneBaselines();
  console.log(
    Object.entries(removed)
      .map(([name, count]) => `${name}: removed ${count} stale keys`)
      .join('\n'),
  );
}
