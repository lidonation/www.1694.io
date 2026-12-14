import { describe, expect, it } from 'vitest';
import vectors from '../../../docs/specs/ui-ux/assets/26-survey-vectors/vectors.json';
import {
  surveyAnswersProblem,
  type SurveyAnswerRule,
} from './survey-answer-rules';

type VectorTx = {
  kind: string;
  txContext: { txId: string };
  payloadJson: { '17': [number, Record<string, unknown>[]] };
};
const payload = (tx: unknown) => (tx as VectorTx).payloadJson['17'][1];

// Translate the definition vectors' ledger tuples independently of the validator.
function rulesFor(
  sets: readonly (typeof vectors.sets)[number][],
  ref: unknown,
): SurveyAnswerRule[] {
  const [hash, index] = ref as [string, number];
  const tx = sets
    .flatMap(({ transactions }) => transactions as unknown as VectorTx[])
    .find((tx) => tx.kind === 'definitions' && tx.txContext.txId === hash);
  if (!tx) throw new Error('Missing fixture definition');
  const definition = payload(tx)[index] as { 7: unknown[][] };
  return definition[7].map((fields, question) => {
    const [tag, , config, a, b] = fields;
    const requiredIndex =
      tag === 2 || tag === 3 || tag === 6 ? 5 : tag === 5 ? 4 : 3;
    const required = fields[requiredIndex] === 1;
    const optionCount = Array.isArray(config) ? config.length : Number(config);
    switch (tag) {
      case 0:
        return { question, required, tag };
      case 1:
        return { question, required, tag, optionCount };
      case 2:
      case 3:
        return {
          question,
          required,
          tag,
          optionCount,
          min: Number(a),
          max: Number(b),
        };
      case 4: {
        const [min, max, step = null] = config as number[];
        return { question, required, tag, min, max, step };
      }
      case 5:
        return { question, required, tag, optionCount, budget: Number(a) };
      case 6: {
        const scale = Array.isArray(a) ? (a as (number | string)[]) : null;
        return {
          question,
          required,
          tag,
          optionCount,
          requireAll: b === 1,
          scale: !scale
            ? { kind: 'labels', count: Number(a) }
            : typeof scale[0] === 'string'
              ? { kind: 'labels', count: scale.length }
              : {
                  kind: 'numeric',
                  min: Number(scale[0]),
                  max: Number(scale[1]),
                  step: scale[2] == null ? null : Number(scale[2]),
                },
        };
      }
      default:
        throw new Error('Unknown fixture tag');
    }
  });
}

describe('surveyAnswersProblem', () => {
  for (const set of vectors.sets) {
    for (const tx of set.transactions.filter((tx) => tx.kind === 'responses')) {
      for (const [index, item] of tx.items.entries()) {
        if (!('counted' in item.expected) || !item.expected.counted) continue;
        const response = payload(tx)[index];
        it(`accepts ${set.id}/${tx.label}#${index}`, () => {
          expect(
            surveyAnswersProblem(response['4'], rulesFor([set], response['1'])),
          ).toBeNull();
        });
      }
    }
  }

  // Invalid vectors 04–14 exercise the gateway's answer-only decisions.
  for (const vector of vectors.invalid.slice(3, 14)) {
    it(`matches the gateway reason for ${vector.id}`, () => {
      const set = vectors.sets.find(({ id }) => id === vector.targetSet);
      if (!set) throw new Error(`Missing definition for ${vector.id}`);
      const response = payload(vector.transaction)[0];
      expect(
        surveyAnswersProblem(response['4'], rulesFor([set], response['1'])),
      ).toBe(vector.reason);
    });
  }

  const rules: SurveyAnswerRule[] = [
    { question: 0, tag: 1, optionCount: 2, required: false },
  ];

  it('distinguishes no answers from abstaining on an optional question', () => {
    expect(surveyAnswersProblem([], rules)).toBe('no_answers');
    expect(surveyAnswersProblem([[1, 0, 0]], rules)).toBeNull();
  });

  it.each(
    [
      null,
      [[1, 0]],
      [[0, 0, null]],
      [[0, 0, ['é'.repeat(33)]]],
      [[0, 0, { invalid: true }]],
      [[1, 0, -1]],
      [[7, 0, 0]],
      [[5, 0, [[0, -1]]]],
      [[4, 0, 1.5]],
    ].map((input) => ({ input })),
  )(
    'rejects malformed tagged answers before looking up the question (%j)',
    ({ input }) =>
      expect(surveyAnswersProblem(input, rules)).toBe('answer_shape_mismatch'),
  );

  it('checks duplicate questions before unknown questions and duplicate options before selection count', () => {
    expect(
      surveyAnswersProblem(
        [
          [1, 8, 0],
          [1, 8, 0],
        ],
        rules,
      ),
    ).toBe('duplicate_question');
    expect(
      surveyAnswersProblem(
        [[2, 0, [0, 0]]],
        [
          {
            question: 0,
            tag: 2,
            optionCount: 3,
            min: 0,
            max: 1,
            required: true,
          },
        ],
      ),
    ).toBe('invalid_option');
  });

  it('uses exact integers for grids and point totals', () => {
    const min = '-18446744073709551616';
    expect(
      surveyAnswersProblem(
        [[4, 0, '18446744073709551614']],
        [
          {
            question: 0,
            tag: 4,
            min,
            max: '18446744073709551615',
            step: 2,
            required: true,
          },
        ],
      ),
    ).toBeNull();
    expect(
      surveyAnswersProblem(
        [
          [
            5,
            0,
            [
              [0, '9007199254740992'],
              [1, 1],
            ],
          ],
        ],
        [
          {
            question: 0,
            tag: 5,
            optionCount: 2,
            budget: '9007199254740993',
            required: true,
          },
        ],
      ),
    ).toBeNull();
  });
});
