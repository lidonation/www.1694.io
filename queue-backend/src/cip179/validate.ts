import type { Answer, Definition, Question, RatingScale } from './payload';

/** Why a survey definition does not count. */
export type SurveyInvalidReason =
  | 'malformed'
  | 'unsupported_version'
  | 'invalid_roles'
  | 'invalid_question'
  | 'end_epoch_not_future'
  | 'owner_not_proven';

/** Why a response is excluded, in the order they are checked. */
export const EXCLUSION_REASONS = [
  'malformed',
  'unsupported_version',
  'self_reference',
  'survey_not_found',
  'survey_invalid',
  'survey_cancelled',
  'after_end_epoch',
  'role_not_eligible',
  'answer_shape_mismatch',
  'duplicate_question',
  'unknown_question',
  'wrong_answer_tag',
  'invalid_option',
  'selection_count',
  'numeric_out_of_range',
  'numeric_step',
  'points_budget',
  'rating_out_of_scale',
  'rating_incomplete',
  'missing_required',
  'no_proof',
  'role_not_held',
  'sealed_not_revealed',
  'role_lost_at_end_epoch',
] as const;
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number];
export type AnswerReason = Extract<
  ExclusionReason,
  | 'duplicate_question'
  | 'unknown_question'
  | 'wrong_answer_tag'
  | 'invalid_option'
  | 'selection_count'
  | 'numeric_out_of_range'
  | 'numeric_step'
  | 'points_budget'
  | 'rating_out_of_scale'
  | 'rating_incomplete'
  | 'missing_required'
>;

const VALID_ROLES = new Set([0, 1, 2, 3, 4]);

function questionValid(q: Question, external: boolean): boolean {
  if ('options' in q && q.options === null && !external) return false;
  switch (q.tag) {
    case 2:
      return (
        q.minSelections <= q.maxSelections && q.maxSelections <= q.optionCount
      );
    case 3:
      return q.minRanked <= q.maxRanked && q.maxRanked <= q.optionCount;
    case 4:
      return q.min <= q.max;
    case 6:
      if (q.scale.kind === 'numeric') return q.scale.min <= q.scale.max;
      return q.scale.kind === 'labels' || external;
    default:
      return true;
  }
}

/** Checks a decoded definition that needs no chain lookups (implementation guide step 1). */
export function definitionProblem(
  d: Definition,
  inclusionEpoch: number,
): SurveyInvalidReason | null {
  if (!d.eligibleRoles.every((r) => VALID_ROLES.has(r))) return 'invalid_roles';
  const external = d.contentAnchor !== null;
  if (!d.questions.every((q) => questionValid(q, external)))
    return 'invalid_question';
  if (d.endEpoch <= inclusionEpoch) return 'end_epoch_not_future';
  return null;
}

const onGrid = (v: bigint, min: bigint, max: bigint, step: bigint | null) =>
  v >= min && v <= max && (step === null || (v - min) % step === 0n);

function ratingFits(r: bigint, scale: RatingScale): boolean {
  if (scale.kind === 'numeric')
    return onGrid(r, scale.min, scale.max, scale.step);
  const levels = scale.kind === 'labels' ? scale.labels.length : scale.count;
  return r >= 0n && r < BigInt(levels);
}

/** Valid, unique option indices for the question. */
const optionsFit = (indices: number[], count: number) =>
  new Set(indices).size === indices.length && indices.every((i) => i < count);

function answerProblem(a: Answer, q: Question): AnswerReason | null {
  if (a.tag !== q.tag) return 'wrong_answer_tag';
  switch (a.tag) {
    case 1:
      return a.option < (q as { optionCount: number }).optionCount
        ? null
        : 'invalid_option';
    case 2: {
      const m = q as Extract<Question, { tag: 2 }>;
      if (!optionsFit(a.options, m.optionCount)) return 'invalid_option';
      return a.options.length >= m.minSelections &&
        a.options.length <= m.maxSelections
        ? null
        : 'selection_count';
    }
    case 3: {
      const m = q as Extract<Question, { tag: 3 }>;
      if (!optionsFit(a.ranking, m.optionCount)) return 'invalid_option';
      return a.ranking.length >= m.minRanked && a.ranking.length <= m.maxRanked
        ? null
        : 'selection_count';
    }
    case 4: {
      const m = q as Extract<Question, { tag: 4 }>;
      if (a.value < m.min || a.value > m.max) return 'numeric_out_of_range';
      return onGrid(a.value, m.min, m.max, m.step) ? null : 'numeric_step';
    }
    case 5: {
      const m = q as Extract<Question, { tag: 5 }>;
      if (
        !optionsFit(
          a.points.map(([o]) => o),
          m.optionCount,
        )
      )
        return 'invalid_option';
      const total = a.points.reduce((sum, [, p]) => sum + p, 0n);
      return total === m.budget ? null : 'points_budget';
    }
    case 6: {
      const m = q as Extract<Question, { tag: 6 }>;
      if (
        !optionsFit(
          a.ratings.map(([o]) => o),
          m.optionCount,
        )
      )
        return 'invalid_option';
      if (!a.ratings.every(([, r]) => ratingFits(r, m.scale)))
        return 'rating_out_of_scale';
      return m.requireAll && a.ratings.length !== m.optionCount
        ? 'rating_incomplete'
        : null;
    }
    default:
      return null;
  }
}

/** Implementation guide step 7: answers against their questions; omissions are abstains. */
export function answersProblem(
  answers: Answer[],
  questions: Question[],
): AnswerReason | null {
  const seen = new Set<number>();
  for (const a of answers) {
    if (seen.has(a.question)) return 'duplicate_question';
    seen.add(a.question);
  }
  for (const a of answers) {
    const q = questions[a.question];
    if (!q) return 'unknown_question';
    const problem = answerProblem(a, q);
    if (problem) return problem;
  }
  return questions.some((q, i) => q.required && !seen.has(i))
    ? 'missing_required'
    : null;
}

export interface SurveyState {
  txHash: string;
  valid: boolean;
  cancelled: boolean;
  endEpoch: number;
  eligibleRoles: number[];
  sealed: boolean;
  questions: Question[];
  /** True once the chain has passed the end epoch and roles were re-checked. */
  final: boolean;
  /** `txhash#index` of every action whose link to this survey is valid. */
  linkedActions: ReadonlySet<string>;
}

export interface ResponseFacts {
  txHash: string;
  epoch: number;
  malformedReason: 'malformed' | 'unsupported_version' | null;
  role: number | null;
  answers: Answer[] | null;
  sealed: boolean;
  signerProof: 'required_signers' | 'native_script' | null;
  /** Actions this transaction voted on with the response credential in the claimed role. */
  voteActions: readonly string[];
  roleHeld: boolean | null;
  roleHeldEndEpoch: boolean | null;
  surveyTxHash: string | null;
}

export type Proof = 'required_signers' | 'native_script' | 'vote_binding';
export type Decision =
  | { counted: true; reason: null; proof: Proof }
  | { counted: false; reason: ExclusionReason; proof: Proof | null };

const excluded = (
  reason: ExclusionReason,
  proof: Proof | null = null,
): Decision => ({
  counted: false,
  reason,
  proof,
});

/** Implementation guide steps 5 to 10 for one response, from stored facts only. */
export function decide(r: ResponseFacts, survey: SurveyState | null): Decision {
  if (r.malformedReason) return excluded(r.malformedReason);
  if (r.surveyTxHash === r.txHash) return excluded('self_reference');
  if (!survey) return excluded('survey_not_found');
  if (!survey.valid) return excluded('survey_invalid');
  if (survey.cancelled) return excluded('survey_cancelled');
  if (r.epoch > survey.endEpoch) return excluded('after_end_epoch');
  if (!survey.eligibleRoles.includes(r.role))
    return excluded('role_not_eligible');
  if (survey.sealed !== r.sealed) return excluded('answer_shape_mismatch');
  if (r.answers) {
    const problem = answersProblem(r.answers, survey.questions);
    if (problem) return excluded(problem);
  }
  const proof: Proof | null = r.voteActions.some((a) =>
    survey.linkedActions.has(a),
  )
    ? 'vote_binding'
    : r.signerProof;
  if (!proof) return excluded('no_proof');
  if (!r.roleHeld) return excluded('role_not_held', proof);
  if (r.sealed) return excluded('sealed_not_revealed', proof);
  if (survey.final && r.roleHeldEndEpoch === false)
    return excluded('role_lost_at_end_epoch', proof);
  return { counted: true, reason: null, proof };
}

export interface ChainPosition {
  slot: bigint;
  txIndex: number;
  responseIndex: number;
}

/** Chain order (slot, position in block, position in payload). */
export function compareChain(a: ChainPosition, b: ChainPosition): number {
  if (a.slot !== b.slot) return a.slot < b.slot ? -1 : 1;
  if (a.txIndex !== b.txIndex) return a.txIndex - b.txIndex;
  return a.responseIndex - b.responseIndex;
}

/** Step 11: the newest counted response per role and credential wins. */
export function newestCounted<
  T extends ChainPosition & {
    counted: boolean;
    role: number | null;
    credential: string | null;
  },
>(responses: T[]): Set<T> {
  const newest = new Map<string, T>();
  for (const r of responses) {
    if (!r.counted) continue;
    const key = `${r.role}:${r.credential}`;
    const current = newest.get(key);
    if (!current || compareChain(r, current) > 0) newest.set(key, r);
  }
  return new Set(newest.values());
}
