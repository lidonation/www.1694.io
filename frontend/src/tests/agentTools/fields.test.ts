import { expect, test } from 'vitest';
import { z } from 'zod';
import {
  adaAmountSchema,
  adaDecimal,
  cutText,
  drepName,
  drepNameSource,
  lovelaceAsAda,
} from '../../../../packages/agent-tools/src/fields';

test.each([
  ['0', '0'],
  [1, '0.000001'],
  ['1000000', '1'],
  ['-1500000', '-1.5'],
  ['-1', '-0.000001'],
  ['0001230000', '1.23'],
  ['45000000000000001', '45000000000.000001'],
])('writes %s lovelace as %s ada', (lovelace, ada) => {
  expect(lovelaceAsAda.parse(lovelace)).toBe(ada);
  expect(adaAmountSchema.parse(ada)).toBe(ada);
});

test.each(['1.5', '', 'abc', '1e6', 1.5, 2 ** 53, null])(
  'refuses %s as a lovelace amount',
  (value) => {
    expect(lovelaceAsAda.safeParse(value).success).toBe(false);
  },
);

test.each([
  [{ given_name: ' Ada ' }, { name: 'Ada', verified: true }],
  [
    { given_name: 'Ada', metadataStatus: 'unverified' },
    { name: 'Ada', verified: false },
  ],
  [
    { given_name: 'Ada', unverified_name: 'Eve' },
    { name: 'Ada', verified: true },
  ],
  [{ unverified_name: 'Eve' }, { name: 'Eve', verified: false }],
  [{ given_name: ' ', unverified_name: null }, { name: null }],
])('names the DRep in %o', (row, named) => {
  expect(drepName(z.object(drepNameSource).parse(row))).toEqual(named);
});

test('does not compile without the fields that say a name is unverified', () => {
  // @ts-expect-error A forgotten field would report every name as verified.
  expect(drepName({ given_name: 'Ada' })).toBeDefined();
});

test('cuts long text within the limit and says so', () => {
  expect(cutText('short', 5)).toEqual({ text: 'short', cut: false });
  expect(cutText('longer text', 8)).toEqual({ text: 'longer…', cut: true });
  expect(cutText('text', 1)).toEqual({ text: '…', cut: true });
  // No room left keeps nothing.
  expect(cutText('text', 0)).toEqual({ text: '', cut: true });
  expect(cutText('text', -2)).toEqual({ text: '', cut: true });
  // Never half of an emoji.
  expect(cutText('ab😀cd', 4)).toEqual({ text: 'ab…', cut: true });
});

test('cuts text by its length in the result, where a quote takes two characters', () => {
  const { text, cut } = cutText('"'.repeat(100), 21);
  expect(cut).toBe(true);
  expect(text).toBe(`${'"'.repeat(10)}…`);
  expect(cutText('""', 4)).toEqual({ text: '""', cut: false });
});

test.each([
  [494077319.387391, '494077319.387391'],
  [0.0000001, '0'],
  [1e21, null],
  ['12.500000', '12.5'],
  ['10', '10'],
  ['1e3', null],
])('reads %s ada as %s', (ada, expected) => {
  const read = adaDecimal.safeParse(ada);
  expect(read.success ? read.data : null).toBe(expected);
});
