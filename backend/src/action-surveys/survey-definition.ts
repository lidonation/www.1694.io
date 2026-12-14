import type { Cip179Answer } from './cip179-answers.contract';
import {
  CIP179_CHUNK_BYTES,
  cip179AnswerItems,
} from './cip179-answers.contract';
import {
  encodeCip179Value,
  type Cip179Definition,
  type Cip179Question,
} from './cip179-metadata';
import {
  QUICKNET_CHAIN_HASH,
  QUICKNET_GENESIS_TIME,
  QUICKNET_PERIOD_SECONDS,
  type SurveyDraft,
  type SurveyProblem,
  type SurveyQuestion,
} from './survey-build.contract';

const ROLES = new Set([0, 1, 2, 3, 4]);
const PADDING_BLOCK = 64;

const optionsOf = (q: SurveyQuestion) => ('options' in q ? q.options : []);
const ratingLabels = (q: SurveyQuestion) =>
  q.type === 6 && q.scale.kind === 'labels' ? q.scale.labels : [];

function questionValid(q: SurveyQuestion) {
  if (q.type !== 4 && optionsOf(q).length < 2) return false;
  switch (q.type) {
    case 2:
    case 3:
      return q.min >= 0 && q.min <= q.max && q.max <= q.options.length;
    case 4:
      return q.min <= q.max && (q.step === undefined || q.step > 0);
    case 5:
      return q.budget > 0;
    case 6: {
      if (q.scale.kind === 'labels') return q.scale.labels.length >= 2;
      const step = q.scale.step ?? 1;
      return step > 0 && q.scale.max - q.scale.min >= step;
    }
    default:
      return true;
  }
}

/**
 * What the gateway would refuse in this definition (`definition_problem`),
 * with the CIP's own limits the gateway decodes before judging: a positive
 * step and budget, two options, two rating levels and at least one question.
 */
export function surveyProblem(
  survey: SurveyDraft,
  endEpoch: number,
  inclusionEpoch: number,
): { reason: SurveyProblem; question?: number } | null {
  const { roles, questions } = survey;
  if (
    !roles.length ||
    new Set(roles).size !== roles.length ||
    !roles.every((role) => ROLES.has(role))
  )
    return { reason: 'invalid_roles' };
  if (!questions.length) return { reason: 'invalid_question' };
  const invalid = questions.findIndex((q) => !questionValid(q));
  if (invalid >= 0) return { reason: 'invalid_question', question: invalid };
  if (endEpoch <= inclusionEpoch) return { reason: 'end_epoch_not_future' };
  return null;
}

/** D13: a label over 64 bytes cannot be stored on chain, so the text moves out. */
export function labelsOverflow(survey: SurveyDraft) {
  return survey.questions.some((q) =>
    [...optionsOf(q), ...ratingLabels(q)].some(
      (label) => Buffer.byteLength(label) > CIP179_CHUNK_BYTES,
    ),
  );
}

/** The CIP-179 JSON profile: title, description, and per question its prompt and labels in order. */
export function presentationDocument(survey: SurveyDraft): Buffer {
  return Buffer.from(
    JSON.stringify({
      specVersion: 5,
      kind: 'cardano-survey-presentation',
      title: survey.title,
      description: survey.description,
      questions: survey.questions.map((q) => {
        const labels = ratingLabels(q);
        return {
          prompt: q.prompt,
          ...('options' in q && { options: q.options }),
          ...(labels.length && { ratingLabels: labels }),
        };
      }),
    }),
  );
}

function wireQuestion(q: SurveyQuestion, external: boolean): Cip179Question {
  const prompt = external ? '' : q.prompt;
  const required = q.required === true;
  const choices = (options: readonly string[]) =>
    external ? options.length : options;
  switch (q.type) {
    case 1:
      return { type: 1, prompt, required, optionsOrCount: choices(q.options) };
    case 2:
    case 3:
      return {
        type: q.type,
        prompt,
        required,
        optionsOrCount: choices(q.options),
        min: q.min,
        max: q.max,
      };
    case 4:
      return {
        type: 4,
        prompt,
        required,
        grid: q.step === undefined ? [q.min, q.max] : [q.min, q.max, q.step],
      };
    case 5:
      return {
        type: 5,
        prompt,
        required,
        optionsOrCount: choices(q.options),
        budget: q.budget,
      };
    case 6:
      return {
        type: 6,
        prompt,
        required,
        optionsOrCount: choices(q.options),
        scale:
          q.scale.kind === 'labels'
            ? choices(q.scale.labels)
            : q.scale.step === undefined
              ? [q.scale.min, q.scale.max]
              : [q.scale.min, q.scale.max, q.scale.step],
        requireAll: q.requireAll,
      };
  }
}

export function surveyDefinition(
  survey: SurveyDraft,
  {
    owner,
    endEpoch,
    sealed,
    anchor,
  }: {
    owner: string;
    endEpoch: number;
    sealed?: { round: number; paddingSize: number };
    /** External-content mode: the presentation document's address and blake2b-256. */
    anchor?: { uri: string; hash: string };
  },
): Cip179Definition {
  const external = anchor !== undefined;
  return {
    owner: [0, owner],
    title: external ? '' : survey.title,
    description: external ? '' : survey.description,
    roles: survey.roles,
    endEpoch,
    mode: sealed
      ? [1, QUICKNET_CHAIN_HASH, sealed.round, sealed.paddingSize]
      : [0],
    questions: survey.questions.map((q) => wireQuestion(q, external)),
    ...(anchor && { anchor }),
  };
}

/** The end of `[min, max]` whose CBOR is longest: no value on the grid encodes longer. */
const widest = (min: number, max: number) =>
  encodeCip179Value(max).length >= encodeCip179Value(min).length ? max : min;

/** The highest `count` distinct indices below `options`: the longest selection. */
const highest = (options: number, count: number) =>
  Array.from({ length: count }, (_, i) => options - 1 - i);

/**
 * Section 9: the largest possible encoded answer, rounded up to 64 bytes, so
 * every sealed answer has the same length. Points are bounded by the budget
 * on each pair, which can only over-count.
 */
export function paddingSize(survey: SurveyDraft) {
  const answers: Cip179Answer[] = survey.questions.map((q, question) => {
    switch (q.type) {
      case 1:
        return { question, type: 1, option: q.options.length - 1 };
      case 2:
      case 3:
        return {
          question,
          type: q.type,
          options: highest(q.options.length, q.max),
        };
      case 4:
        return { question, type: 4, value: widest(q.min, q.max) };
      case 5:
        return {
          question,
          type: 5,
          pairs: highest(q.options.length, q.options.length).map(
            (option) => [option, q.budget] as const,
          ),
        };
      case 6: {
        const rating =
          q.scale.kind === 'labels'
            ? q.scale.labels.length - 1
            : widest(q.scale.min, q.scale.max);
        return {
          question,
          type: 6,
          pairs: highest(q.options.length, q.options.length).map(
            (option) => [option, rating] as const,
          ),
        };
      }
    }
  });
  const size = encodeCip179Value(cip179AnswerItems(answers)).length;
  return Math.ceil(size / PADDING_BLOCK) * PADDING_BLOCK;
}

/** D9: the first quicknet round published after `time` (Unix seconds). */
export function firstRoundAfter(time: number) {
  return (
    Math.floor((time - QUICKNET_GENESIS_TIME) / QUICKNET_PERIOD_SECONDS) + 2
  );
}

/** The end of `epoch`, projected from the current epoch's boundaries. */
export function epochEndsAt(
  current: { epoch: number; start_time: number; end_time: number },
  epoch: number,
) {
  return (
    current.end_time +
    (epoch - current.epoch) * (current.end_time - current.start_time)
  );
}
