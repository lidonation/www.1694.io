import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  compareConstitutions,
  compareOnce,
  ComparisonBudgetExceeded,
  wordDiff,
} from './constitution-comparison';
import { parseConstitutionText } from './constitution-text';
import type { ComparisonLocation } from './constitution-comparison.types';
import type { ConstitutionText } from './constitution.types';
// Extracted from the approved compare/blockOps/wdiff at a53fdfea (spec 13).
import prototype from './fixtures/comparison-prototype.json';

const parse = (id: string) =>
  parseConstitutionText(
    readFileSync(join(__dirname, 'fixtures', `constitution-${id}.md`), 'utf8'),
  );
const loc = (s: ComparisonLocation | null) =>
  s &&
  `${s.part.label.toUpperCase()}|${s.heading?.match(/^(?:Section\s+)?(\d+(?:\.\d+)*)/i)?.[1] ?? s.heading?.toLowerCase() ?? ''}`;

it.each(prototype)(
  'matches the prototype section alignment: $from → $to',
  ({ from, to, counts, sections }) => {
    const comparison = compareConstitutions(parse(from), parse(to));
    expect(comparison.counts).toEqual(counts);
    expect(
      comparison.sections
        .filter((s) => s.kind !== 'same')
        .map((s) => [s.kind, loc(s), loc(s.was), loc(s.wordingNowIn)]),
    ).toEqual(sections);
    const numbers = [
      ...new Set(
        comparison.sections.flatMap((s) =>
          s.changeNumber
            ? [s.changeNumber]
            : s.blocks.flatMap((b) =>
                b.runs.flatMap((r) => (r.changeNumber ? [r.changeNumber] : [])),
              ),
        ),
      ),
    ];
    expect(numbers).toEqual(
      Array.from({ length: comparison.changeCount }, (_, i) => i + 1),
    );
  },
);

it('finds all 225 navigation stops between verified v1.0 and v2.4', () => {
  expect(compareConstitutions(parse('1.0'), parse('2.4')).changeCount).toBe(
    225,
  );
});

const doc = (sections: [number, ...string[]][]): ConstitutionText => ({
  title: null,
  parts: [
    {
      slug: 'article-i',
      label: 'Article I',
      title: 'ARTICLE I',
      sections: sections.map(([num, ...blocks]) => ({
        slug: `article-i-section-${num}`,
        title: `Section ${num}`,
        blocks: blocks.map((text) => ({ type: 'paragraph', text })),
      })),
    },
  ],
});

it('distinguishes moves, moved rewrites, and unchanged words', () => {
  const before = doc([
    [1, 'a completely separate paragraph'],
    [2, 'we must preserve the open and healthy network'],
  ]);
  const after = doc([
    [3, 'a completely separate paragraph'],
    [4, 'we must preserve the open and healthy commons'],
  ]);
  const result = compareConstitutions(before, after);
  expect(result.counts).toEqual({ changed: 0, moved: 2, added: 0, removed: 0 });
  expect(result.sections).toMatchObject([
    { kind: 'moved', moved: true, was: { heading: 'Section 1' } },
    { kind: 'changed', moved: true, was: { heading: 'Section 2' } },
  ]);
  expect(
    compareConstitutions(doc([[1, 'Same words!']]), doc([[1, 'same WORDS']]))
      .changeCount,
  ).toBe(0);
});

it('joins a short unchanged word into a single rewrite', () => {
  expect(
    wordDiff('Start red or blue today', 'Start pink or gold today'),
  ).toEqual([
    { kind: 'equal', text: 'Start ' },
    { kind: 'removed', text: 'red or blue' },
    { kind: 'added', text: 'pink or gold' },
    { kind: 'equal', text: ' today' },
  ]);
});

it('word runs reproduce both inputs, including punctuation and whitespace', () => {
  const values = [
    '',
    'α café 42!',
    'α café 7!',
    'red and blue',
    'red or blue',
    '  a b c\n',
    'xxyxyx',
  ];
  for (const before of values)
    for (const after of values) {
      const runs = wordDiff(before, after);
      expect(
        runs
          .filter((r) => r.kind !== 'added')
          .map((r) => r.text)
          .join(''),
      ).toBe(before);
      expect(
        runs
          .filter((r) => r.kind !== 'removed')
          .map((r) => r.text)
          .join(''),
      ).toBe(after);
    }
});

it('remembers each outcome for the parsed pair, including an over-budget one', () => {
  const before = parse('1.0'),
    after = parse('2.4');
  const first = compareOnce(before, after);
  expect(compareOnce(before, after)).toBe(first);
  expect(compareOnce(after, before)).not.toBe(first);

  const many = (seed: number) =>
    doc(
      Array.from({ length: 240 }, (_, s): [number, string] => [
        s,
        Array.from(
          { length: 40 },
          (_, w) => `w${(w * 7919 + (seed + s) * 104729) % 5000}`,
        ).join(' '),
      ]),
    );
  const [large, other] = [many(1), many(2)];
  let exceeded: unknown;
  try {
    compareOnce(large, other);
  } catch (error) {
    exceeded = error;
  }
  expect(exceeded).toBeInstanceOf(ComparisonBudgetExceeded);
  expect.assertions(4);
  try {
    compareOnce(large, other);
  } catch (error) {
    expect(error).toBe(exceeded);
  }
});
