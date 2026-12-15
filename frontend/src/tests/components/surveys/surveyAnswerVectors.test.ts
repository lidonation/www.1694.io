import { expect, test } from 'vitest';
import vectors from '../../../../../docs/specs/ui-ux/assets/26-survey-vectors/vectors.json';
import {
  checkAnswer,
  parseAnswerRule,
  type QuestionDraft,
} from '@/components/surveys/surveyAnswerDraft';

// The backend survey-answer-rules suite runs these same ledger vectors. Translate
// raw ledger question tuples to the gateway read DTO, not to the form's rules.
function questionSpec([tag, , config, a, b, c]: unknown[], index: number) {
  const count = Array.isArray(config) ? config.length : Number(config);
  const [min, max, step] = tag === 4 ? (config as unknown[]) : [];
  const scale = Number.isInteger(a)
    ? { kind: 'count', count: a }
    : Array.isArray(a) && typeof a[0] === 'string'
      ? { kind: 'labels', labels: a }
      : Array.isArray(a)
        ? { kind: 'numeric', min: a[0], max: a[1], step: a[2] }
        : undefined;
  const raw = {
    question_index: index,
    type_tag: Number(tag),
    options: null,
    option_count: [0, 4].includes(Number(tag)) ? null : count,
    required:
      (tag === 2 || tag === 3 || tag === 6 ? c : tag === 5 ? b : a) === 1,
    spec: {
      minSelections: a,
      maxSelections: b,
      minRanked: a,
      maxRanked: b,
      min,
      max,
      step,
      budget: a,
      scale,
      requireAll: b === 1,
    },
  };
  const rule = parseAnswerRule(raw);
  if (!rule) throw new Error(`Missing rule: ${tag}/${index}`);
  return rule;
}

type PayloadItem = { 1?: unknown; 4?: unknown[][]; 7?: unknown[][] };
function payload(transaction: unknown) {
  return (transaction as { payloadJson: { 17: [number, PayloadItem[]] } })
    .payloadJson[17][1];
}

function checkVector(
  set: (typeof vectors.sets)[number],
  response: PayloadItem,
) {
  const [hash, surveyIndex] = response[1] as [string, number];
  const definition = set.transactions.find(
    (tx) => tx.kind === 'definitions' && tx.txContext.txId === hash,
  );
  if (!definition) throw new Error(`Missing definition: ${hash}`);
  const rules = payload(definition)[surveyIndex]![7]!.map(questionSpec);
  const drafts = new Map<number, QuestionDraft>();
  for (const [tag, question, value] of response[4]!) {
    const index = Number(question);
    if (drafts.has(index) || rules[index]?.tag !== tag) return null;
    if (tag === 1) drafts.set(index, { choices: [Number(value)] });
    if (tag === 2 || tag === 3)
      drafts.set(index, { choices: value as number[] });
    if (tag === 4) drafts.set(index, { number: String(value) });
    if (tag === 5 || tag === 6)
      drafts.set(index, {
        values: Object.fromEntries(
          (value as [number, number][]).map(([option, points]) => [
            option,
            String(points),
          ]),
        ),
      });
  }
  const result = rules.map((rule) =>
    checkAnswer(rule, drafts.get(rule.index) ?? { skipped: true }),
  );
  return result.some(({ error }) => error)
    ? null
    : result.flatMap(({ answer }) => (answer ? [answer] : []));
}

for (const set of vectors.sets.filter(({ id }) => !id.startsWith('q0-'))) {
  for (const tx of set.transactions.filter(
    ({ kind }) => kind === 'responses',
  )) {
    for (const [index, item] of tx.items.entries()) {
      if (!('counted' in item.expected) || !item.expected.counted) continue;
      const response = payload(tx)[index]!;
      test(`round-trips the counted ${set.id}/${tx.label}#${index} ledger answers`, () => {
        const expected = response[4]!
          .map(([tag, question, value]) => [
            tag,
            question,
            tag === 4
              ? String(value)
              : tag === 5 || tag === 6
                ? (value as [number, number][])
                    .slice()
                    .sort(([left], [right]) => left - right)
                    .map(([option, score]) => [option, String(score)])
                : tag === 2
                  ? (value as number[])
                      .slice()
                      .sort((left, right) => left - right)
                  : value,
          ])
          .sort((left, right) => Number(left[1]) - Number(right[1]));
        expect(checkVector(set, response)).toEqual(expected);
      });
    }
  }
}

for (const vector of vectors.invalid.slice(3, 14)) {
  test(`blocks the gateway's ${vector.id} vector`, () => {
    const set = vectors.sets.find(({ id }) => id === vector.targetSet);
    if (!set) throw new Error(`Missing definition: ${vector.targetSet}`);
    expect(checkVector(set, payload(vector.transaction)[0]!)).toBeNull();
  });
}
