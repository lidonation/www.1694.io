import { expect, test } from 'vitest';
import {
  checkAnswer,
  parseAnswerRule,
} from '@/components/surveys/surveyAnswerDraft';
import type { SurveyQuestion } from '@/services/requests/surveyDetail';

const question = (
  type_tag: number,
  spec: SurveyQuestion['spec'],
  required = false,
): SurveyQuestion => ({
  question_index: 3,
  type_tag,
  required,
  spec,
  option_count: 3,
  options: null,
});

test('distinguishes deliberate none, unanswered and skipped', () => {
  const rule = parseAnswerRule(
    question(2, { minSelections: 0, maxSelections: 2 }),
  )!;
  expect(checkAnswer(rule, {})).toMatchObject({ error: ['answerMissing'] });
  expect(checkAnswer(rule, { skipped: true })).toEqual({});
  expect(checkAnswer(rule, { choices: [] })).toEqual({ answer: [2, 3, []] });
  expect(checkAnswer(rule, { choices: [2, 0] })).toEqual({
    answer: [2, 3, [0, 2]],
  });
  expect(checkAnswer(rule, { choices: [0, 1, 2] })).toMatchObject({
    error: ['chooseMax', { count: 2 }],
  });
});

test('distinguishes a numeric grid error from a range error without rounding ledger integers', () => {
  const rule = parseAnswerRule(
    question(4, { min: '9007199254740993', max: '9007199254740999', step: 3 }),
  )!;
  expect(checkAnswer(rule, { number: '9007199254740995' })).toMatchObject({
    error: [
      'numericStep',
      { step: '3', low: '9007199254740993', high: '9007199254740996' },
    ],
  });
  expect(checkAnswer(rule, { number: '9007199254740992' }).error?.[0]).toBe(
    'numericRange',
  );
  expect(checkAnswer(rule, { number: '9007199254740999' }).answer).toEqual([
    4,
    3,
    '9007199254740999',
  ]);
});

test('enforces ranking order, points budget and rating completeness', () => {
  const rank = parseAnswerRule(question(3, { minRanked: 2, maxRanked: 3 }))!;
  expect(checkAnswer(rank, { choices: [1] }).error?.[0]).toBe('rankMin');
  expect(checkAnswer(rank, { choices: [2, 0] }).answer).toEqual([3, 3, [2, 0]]);
  const points = parseAnswerRule(question(5, { budget: 100 }))!;
  expect(checkAnswer(points, { values: { 0: '80' } }).error).toEqual([
    'pointsLeft',
    { budget: '100', count: '20' },
  ]);
  expect(checkAnswer(points, { values: { 0: '101' } }).error?.[0]).toBe(
    'pointsOver',
  );
  expect(checkAnswer(points, { values: { 1: '100' } }).answer).toEqual([
    5,
    3,
    [[1, '100']],
  ]);
  const rating = parseAnswerRule(
    question(6, { scale: { kind: 'count', count: 5 }, requireAll: true }),
  )!;
  expect(checkAnswer(rating, { values: { 0: '0' } }).error).toEqual([
    'ratingIncomplete',
    { count: 2 },
  ]);
  expect(
    checkAnswer(rating, { values: { 0: '0', 1: '4', 2: '2' } }).answer,
  ).toEqual([
    6,
    3,
    [
      [0, '0'],
      [1, '4'],
      [2, '2'],
    ],
  ]);
  expect(checkAnswer(rating, { values: { 0: '5' } }).error?.[0]).toBe(
    'ratingScale',
  );
});

test('required questions cannot be skipped; optional custom questions abstain', () => {
  expect(
    checkAnswer(parseAnswerRule(question(1, {}, true))!, { skipped: true })
      .error?.[0],
  ).toBe('requiredAnswer');
  expect(checkAnswer(parseAnswerRule(question(0, {}))!, {})).toEqual({});
  expect(
    checkAnswer(parseAnswerRule(question(0, {}, true))!, {}).error?.[0],
  ).toBe('customUnavailable');
});
