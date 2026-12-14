import { expect, test } from 'vitest';
import { integerSqrt, weightedFigures } from './survey-weighted-figures';

const fraction = (numerator: string, denominator: string) => ({
  numerator,
  denominator,
});

test('multi-select uses the total weight of respondents including empty selections', () => {
  expect(
    weightedFigures(
      2,
      [
        { answer: { tag: 2, question: 0, options: [0, 1] }, weight: 9n },
        { answer: { tag: 2, question: 0, options: [] }, weight: 4n },
      ],
      2,
    ),
  ).toEqual({
    shares: [
      { option: 0, share: fraction('9', '13') },
      { option: 1, share: fraction('9', '13') },
    ],
  });
});

test('ranking only weights first preferences, and points use the weighted total', () => {
  expect(
    weightedFigures(
      3,
      [
        { answer: { tag: 3, question: 0, ranking: [1, 0] }, weight: 9n },
        { answer: { tag: 3, question: 0, ranking: [0, 1] }, weight: 4n },
      ],
      2,
    ),
  ).toEqual({
    shares: [
      { option: 0, share: fraction('4', '13') },
      { option: 1, share: fraction('9', '13') },
    ],
  });
  expect(
    weightedFigures(
      5,
      [
        {
          answer: {
            tag: 5,
            question: 0,
            points: [
              [0, 2],
              [1, 1],
            ],
          },
          weight: 9n,
        },
        { answer: { tag: 5, question: 0, points: [[1, 3]] }, weight: 4n },
      ],
      2,
    ),
  ).toEqual({
    shares: [
      { option: 0, share: fraction('18', '39') },
      { option: 1, share: fraction('21', '39') },
    ],
  });
});

test('numeric range preserves signed values, using the lower median at exactly half', () => {
  expect(
    weightedFigures(
      4,
      [
        {
          answer: { tag: 4, question: 0, value: '9007199254740993' },
          weight: 2n,
        },
        { answer: { tag: 4, question: 0, value: -5 }, weight: 2n },
        { answer: { tag: 4, question: 0, value: -100 }, weight: 0n },
      ],
      0,
    ),
  ).toEqual({ mean: fraction('18014398509481976', '4'), median: '-5' });
  expect(weightedFigures(4, [], 0)).toEqual({ mean: null, median: null });
});

test('rating divides by the weight of the raters of that option only', () => {
  expect(
    weightedFigures(
      6,
      [
        {
          answer: {
            tag: 6,
            question: 0,
            ratings: [
              [0, -1],
              [1, 4],
            ],
          },
          weight: 9n,
        },
        { answer: { tag: 6, question: 0, ratings: [[0, 2]] }, weight: 4n },
      ],
      3,
    ),
  ).toEqual({
    averages: [
      { option: 0, average: fraction('-1', '13') },
      { option: 1, average: fraction('36', '9') },
      { option: 2, average: null },
    ],
  });
});

test('integer square root floors exact values beyond Number precision', () => {
  const root = 4_294_967_295n;
  expect(integerSqrt(root * root - 1n)).toBe(root - 1n);
  expect(integerSqrt(root * root)).toBe(root);
  expect(integerSqrt(root * root + 1n)).toBe(root);
  expect(integerSqrt(0n)).toBe(0n);
});
