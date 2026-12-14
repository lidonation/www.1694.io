import { blake2bHex } from 'blakejs';
import { describe, expect, it } from 'vitest';
import type { Cip179Metadatum } from './cip179-answers.contract';
import { definitionPayload, encodeCip179Value } from './cip179-metadata';
import {
  surveyDraft,
  type SurveyDraft,
  type SurveyQuestion,
} from './survey-build.contract';
import {
  epochEndsAt,
  firstRoundAfter,
  labelsOverflow,
  paddingSize,
  presentationDocument,
  surveyDefinition,
  surveyProblem,
} from './survey-definition';
import { surveyVectors } from './survey-vectors.fixture';

const vectors = surveyVectors;

const single: SurveyQuestion = {
  type: 1,
  prompt: 'Approve?',
  options: ['Yes', 'No'],
};
const survey = (patch: Partial<SurveyDraft> = {}): SurveyDraft => ({
  title: 'Treasury priorities',
  description: 'Tell us what matters.',
  roles: [0, 3],
  endEpoch: 610,
  questions: [single],
  ...patch,
});
const problem = (patch: Partial<SurveyDraft>) =>
  surveyProblem(survey(patch), survey(patch).endEpoch, 600)?.reason ?? null;
const question = (q: SurveyQuestion) => problem({ questions: [single, q] });

describe('definition rules, each matched to the gateway reason it prevents', () => {
  it('accepts a well-formed survey', () => {
    expect(problem({})).toBeNull();
  });

  it.each([
    ['no role', []],
    ['a role CIP-179 does not define', [0, 5]],
    ['a negative role', [-1]],
    ['a repeated role', [3, 3]],
  ])('invalid_roles: %s', (_, roles) => {
    expect(problem({ roles })).toBe('invalid_roles');
  });

  it.each<[string, SurveyQuestion]>([
    ['one option', { type: 1, prompt: '', options: ['Only'] }],
    [
      'more choices required than options',
      { type: 2, prompt: '', options: ['a', 'b'], min: 1, max: 3 },
    ],
    [
      'min above max',
      { type: 3, prompt: '', options: ['a', 'b', 'c'], min: 2, max: 1 },
    ],
    [
      'a negative minimum',
      { type: 2, prompt: '', options: ['a', 'b'], min: -1, max: 1 },
    ],
    ['a zero step', { type: 4, prompt: '', min: 0, max: 10, step: 0 }],
    ['an empty range', { type: 4, prompt: '', min: 5, max: 4 }],
    ['a zero budget', { type: 5, prompt: '', options: ['a', 'b'], budget: 0 }],
    [
      'a one-level numeric scale',
      {
        type: 6,
        prompt: '',
        options: ['a', 'b'],
        scale: { kind: 'numeric', min: 1, max: 5, step: 5 },
        requireAll: false,
      },
    ],
    [
      'a one-label scale',
      {
        type: 6,
        prompt: '',
        options: ['a', 'b'],
        scale: { kind: 'labels', labels: ['only'] },
        requireAll: true,
      },
    ],
  ])('invalid_question: %s', (_, q) => {
    expect(question(q)).toBe('invalid_question');
    expect(surveyProblem(survey({ questions: [single, q] }), 610, 600)).toEqual(
      { reason: 'invalid_question', question: 1 },
    );
  });

  it('invalid_question: a survey without questions', () => {
    expect(problem({ questions: [] })).toBe('invalid_question');
  });

  it('end_epoch_not_future: an end epoch that is the inclusion epoch', () => {
    expect(problem({ endEpoch: 600 })).toBe('end_epoch_not_future');
    expect(problem({ endEpoch: 601 })).toBeNull();
  });

  it('the request schema leaves those rules to the check, and needs one end-epoch source', () => {
    expect(surveyDraft.safeParse(survey({ roles: [9] })).success).toBe(true);
    expect(
      surveyDraft.safeParse({ ...survey(), endEpoch: undefined }).success,
    ).toBe(false);
    expect(surveyDraft.safeParse({ ...survey(), linked: true }).success).toBe(
      false,
    );
    expect(
      surveyDraft.safeParse({ ...survey(), endEpoch: undefined, linked: true })
        .success,
    ).toBe(true);
  });
});

describe('external content (D13)', () => {
  const japanese = 'あ'.repeat(21) + 'a';
  const inJapanese = survey({
    questions: [{ type: 1, prompt: '賛成ですか', options: [japanese, 'No'] }],
  });

  it('moves the text out for a 65-byte label and keeps an ASCII survey inline', () => {
    expect(Buffer.byteLength(japanese)).toBe(64);
    expect(labelsOverflow(inJapanese)).toBe(false);
    const over = survey({
      questions: [
        { type: 1, prompt: '', options: [`${japanese}a`, 'No'] },
        {
          type: 6,
          prompt: '',
          options: ['x', 'y'],
          scale: { kind: 'labels', labels: ['良い', 'い'.repeat(22)] },
          requireAll: false,
        },
      ],
    });
    expect(labelsOverflow(over)).toBe(true);
    expect(labelsOverflow(survey())).toBe(false);
  });

  it('writes the CIP-179 presentation profile, and option counts on chain', () => {
    const draft = survey({
      questions: [
        single,
        {
          type: 6,
          prompt: 'Rate them',
          options: ['a', 'b', 'c'],
          scale: { kind: 'labels', labels: ['bad', 'good'] },
          requireAll: true,
          required: true,
        },
      ],
    });
    const document = presentationDocument(draft);
    expect(JSON.parse(document.toString())).toEqual({
      specVersion: 5,
      kind: 'cardano-survey-presentation',
      title: 'Treasury priorities',
      description: 'Tell us what matters.',
      questions: [
        { prompt: 'Approve?', options: ['Yes', 'No'] },
        {
          prompt: 'Rate them',
          options: ['a', 'b', 'c'],
          ratingLabels: ['bad', 'good'],
        },
      ],
    });
    const hash = blake2bHex(document, undefined, 32);
    const [, [encoded]] = definitionPayload([
      surveyDefinition(draft, {
        owner: 'cd'.repeat(28),
        endEpoch: 610,
        anchor: { uri: 'ipfs://bafy', hash },
      }),
    ]) as [number, Map<number, Cip179Metadatum>[]];
    expect(encoded.get(2)).toBe('');
    expect(encoded.get(3)).toBe('');
    expect(encoded.get(7)).toEqual([
      [1, '', 2],
      [6, '', 3, 2, 1, 1],
    ]);
    expect(
      Buffer.from((encoded.get(8) as Uint8Array[])[1]).toString('hex'),
    ).toBe(hash);
  });
});

describe('sealed surveys (D9, section 9)', () => {
  const sealed = vectors.sealed;

  it('reveals in the first quicknet round after the end epoch, as the vectors do', () => {
    expect(firstRoundAfter(sealed.revealRoundTime - 1)).toBe(
      sealed.revealRound,
    );
    expect(firstRoundAfter(sealed.revealRoundTime)).toBe(
      sealed.revealRound + 1,
    );
  });

  it('projects a future epoch end from the current epoch length', () => {
    expect(
      epochEndsAt({ epoch: 600, start_time: 1000, end_time: 433000 }, 602),
    ).toBe(433000 + 2 * 432000);
  });

  it('pads to the vectors’ figure for the sealed survey', () => {
    const [definition] = sealed.transactions[0].payloadJson['17'][1];
    expect(paddingSize(fromVector(definition))).toBe(sealed.paddingSize);
  });

  it.each(vectors.sets.filter(({ questionType }) => questionType !== 0))(
    '$id: a multiple of 64, at least every answer in the vectors',
    (set) => {
      const [definition] = set.transactions[0].payloadJson['17'][1];
      const padding = paddingSize(fromVector(definition));
      expect(padding % 64).toBe(0);
      const answers = set.transactions
        .filter(({ kind }) => kind === 'responses')
        .flatMap(({ payloadJson }) => payloadJson['17'][1])
        .filter((response) => (response['1'] as [string, number])[1] === 0)
        .map(
          (response) =>
            encodeCip179Value(response['4'] as Cip179Metadatum).length,
        );
      expect(answers.length).toBeGreaterThan(0);
      expect(Math.max(...answers)).toBeLessThanOrEqual(padding);
    },
  );
});

/** A vector's live definition as the builder would have sent it. */
function fromVector(definition: Record<string, unknown>): SurveyDraft {
  const text = (value: unknown) =>
    Array.isArray(value) ? value.join('') : (value as string);
  const labels = (value: unknown) =>
    typeof value === 'number'
      ? Array.from({ length: value }, (_, i) => `option ${i}`)
      : (value as string[]);
  const questions = (definition['7'] as unknown[][]).map(
    ([type, prompt, ...rest]): SurveyQuestion => {
      const base = { prompt: text(prompt) };
      switch (type) {
        case 1:
          return { type: 1, ...base, options: labels(rest[0]) };
        case 2:
        case 3:
          return {
            type,
            ...base,
            options: labels(rest[0]),
            min: rest[1] as number,
            max: rest[2] as number,
          };
        case 4: {
          const [min, max, step] = rest[0] as number[];
          return { type: 4, ...base, min, max, step };
        }
        case 5:
          return {
            type: 5,
            ...base,
            options: labels(rest[0]),
            budget: rest[1] as number,
          };
        default: {
          const scale = rest[1];
          return {
            type: 6,
            ...base,
            options: labels(rest[0]),
            scale:
              Array.isArray(scale) && typeof scale[0] === 'number'
                ? {
                    kind: 'numeric',
                    min: scale[0],
                    max: scale[1] as number,
                    step: scale[2] as number | undefined,
                  }
                : { kind: 'labels', labels: labels(scale) },
            requireAll: rest[2] === 1,
          };
        }
      }
    },
  );
  return survey({ roles: definition['4'] as number[], questions });
}
