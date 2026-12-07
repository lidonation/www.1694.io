import { describe, expect, it } from 'vitest';
import { decodeCbor } from './cbor';
import { CIP179_FIXTURES, fromHex } from './cip179.fixtures';
import { satisfies } from './native-script';
import { Definition, Question, decodePayload } from './payload';
import {
  ExclusionReason,
  ResponseFacts,
  SurveyState,
  decide,
  definitionProblem,
  newestCounted,
} from './validate';

const q = {
  single: {
    tag: 1,
    prompt: 'Yes, No or Abstain',
    options: ['Yes', 'No', 'Abstain'],
    optionCount: 3,
    required: true,
  },
  multi: {
    tag: 2,
    prompt: 'm',
    options: ['a', 'b', 'c'],
    optionCount: 3,
    minSelections: 0,
    maxSelections: 2,
    required: false,
  },
  rank: {
    tag: 3,
    prompt: 'r',
    options: ['a', 'b', 'c'],
    optionCount: 3,
    minRanked: 2,
    maxRanked: 3,
    required: false,
  },
  numeric: {
    tag: 4,
    prompt: 'n',
    min: 10n,
    max: 1000n,
    step: 5n,
    required: false,
  },
  points: {
    tag: 5,
    prompt: 'p',
    options: ['a', 'b'],
    optionCount: 2,
    budget: 100n,
    required: false,
  },
  rating: {
    tag: 6,
    prompt: 't',
    options: ['a', 'b'],
    optionCount: 2,
    scale: { kind: 'numeric', min: 1n, max: 5n, step: null },
    requireAll: true,
    required: false,
  },
  custom: {
    tag: 0,
    prompt: 'c',
    method: { url: 'ipfs://m', hash: '00'.repeat(32) },
    required: false,
  },
} satisfies Record<string, Question>;

const survey = (over: Partial<SurveyState> = {}): SurveyState => ({
  txHash: 'ee'.repeat(32),
  valid: true,
  cancelled: false,
  endEpoch: 600,
  eligibleRoles: [0, 3],
  sealed: false,
  questions: Object.values(q),
  final: false,
  linkedActions: new Set(['aa'.repeat(32) + '#0']),
  ...over,
});
const facts = (over: Partial<ResponseFacts> = {}): ResponseFacts => ({
  txHash: '11'.repeat(32),
  epoch: 590,
  malformedReason: null,
  role: 3,
  answers: [{ tag: 1, question: 0, option: 2 }],
  sealed: false,
  signerProof: 'required_signers',
  voteActions: [],
  roleHeld: true,
  roleHeldEndEpoch: null,
  surveyTxHash: 'ee'.repeat(32),
  ...over,
});
const reason = (f: Partial<ResponseFacts>, s: SurveyState | null = survey()) =>
  decide(facts(f), s).reason;
const withAnswer = (answer: ResponseFacts['answers'][number]) => ({
  answers: [{ tag: 1, question: 0, option: 0 } as const, answer],
});

describe('CIP-179 response decisions', () => {
  it('counts a proven, eligible, well-formed answer', () => {
    expect(decide(facts(), survey())).toEqual({
      counted: true,
      reason: null,
      proof: 'required_signers',
    });
  });

  it.each<[ExclusionReason, Partial<ResponseFacts>, SurveyState | null]>([
    ['malformed', { malformedReason: 'malformed' }, survey()],
    [
      'unsupported_version',
      { malformedReason: 'unsupported_version' },
      survey(),
    ],
    ['self_reference', { surveyTxHash: '11'.repeat(32) }, survey()],
    ['survey_not_found', {}, null],
    ['survey_invalid', {}, survey({ valid: false })],
    ['survey_cancelled', {}, survey({ cancelled: true })],
    ['after_end_epoch', { epoch: 601 }, survey()],
    ['role_not_eligible', { role: 1 }, survey()],
    ['answer_shape_mismatch', {}, survey({ sealed: true })],
    [
      'duplicate_question',
      {
        answers: [
          { tag: 1, question: 0, option: 0 },
          { tag: 1, question: 0, option: 1 },
        ],
      },
      survey(),
    ],
    [
      'unknown_question',
      withAnswer({ tag: 1, question: 9, option: 0 }),
      survey(),
    ],
    [
      'wrong_answer_tag',
      withAnswer({ tag: 1, question: 1, option: 0 }),
      survey(),
    ],
    [
      'invalid_option',
      { answers: [{ tag: 1, question: 0, option: 3 }] },
      survey(),
    ],
    [
      'invalid_option',
      withAnswer({ tag: 2, question: 1, options: [1, 1] }),
      survey(),
    ],
    [
      'selection_count',
      withAnswer({ tag: 2, question: 1, options: [0, 1, 2] }),
      survey(),
    ],
    [
      'selection_count',
      withAnswer({ tag: 3, question: 2, ranking: [2] }),
      survey(),
    ],
    [
      'numeric_out_of_range',
      withAnswer({ tag: 4, question: 3, value: 1005n }),
      survey(),
    ],
    ['numeric_step', withAnswer({ tag: 4, question: 3, value: 12n }), survey()],
    [
      'points_budget',
      withAnswer({
        tag: 5,
        question: 4,
        points: [
          [0, 60n],
          [1, 30n],
        ],
      }),
      survey(),
    ],
    [
      'rating_out_of_scale',
      withAnswer({
        tag: 6,
        question: 5,
        ratings: [
          [0, 6n],
          [1, 1n],
        ],
      }),
      survey(),
    ],
    [
      'rating_incomplete',
      withAnswer({ tag: 6, question: 5, ratings: [[0, 5n]] }),
      survey(),
    ],
    [
      'missing_required',
      { answers: [{ tag: 2, question: 1, options: [] }] },
      survey(),
    ],
    ['no_proof', { signerProof: null }, survey()],
    ['role_not_held', { roleHeld: false }, survey()],
    [
      'sealed_not_revealed',
      { answers: null, sealed: true },
      survey({ sealed: true }),
    ],
    [
      'role_lost_at_end_epoch',
      { roleHeldEndEpoch: false },
      survey({ final: true }),
    ],
  ])('excludes %s', (expected, f, s) => {
    expect(reason(f, s)).toBe(expected);
  });

  it('accepts every valid answer kind, an empty multi-select and abstains on optional questions', () => {
    expect(
      reason({
        answers: [
          { tag: 1, question: 0, option: 2 },
          { tag: 2, question: 1, options: [] },
          { tag: 3, question: 2, ranking: [2, 0] },
          { tag: 4, question: 3, value: 325n },
          { tag: 5, question: 4, points: [[0, 100n]] },
          {
            tag: 6,
            question: 5,
            ratings: [
              [1, 5n],
              [0, 1n],
            ],
          },
          { tag: 0, question: 6, value: { int: 1 } },
        ],
      }),
    ).toBeNull();
  });

  it('accepts a governance-vote binding as proof only for a linked action', () => {
    const drep = { role: 0, signerProof: null };
    expect(
      decide(
        facts({ ...drep, voteActions: ['aa'.repeat(32) + '#0'] }),
        survey(),
      ).proof,
    ).toBe('vote_binding');
    expect(reason({ ...drep, voteActions: ['bb'.repeat(32) + '#0'] })).toBe(
      'no_proof',
    );
    expect(
      decide(
        facts({ role: 0, voteActions: ['bb'.repeat(32) + '#0'] }),
        survey(),
      ).proof,
    ).toBe('required_signers');
  });

  it('keeps a final survey counted when the role still holds at the end epoch', () => {
    expect(
      decide(facts({ roleHeldEndEpoch: true }), survey({ final: true }))
        .counted,
    ).toBe(true);
  });
});

describe('newest valid response wins', () => {
  const row = (
    slot: bigint,
    txIndex: number,
    responseIndex: number,
    counted = true,
    credential = 'c1',
  ) => ({
    slot,
    txIndex,
    responseIndex,
    counted,
    role: 3,
    credential,
  });

  it('orders by slot, then position in block, then position in payload', () => {
    const older = row(120100000n, 2, 0);
    const latest = row(120100005n, 0, 0);
    expect([...newestCounted([latest, older])]).toEqual([latest]);
    const first = row(10n, 0, 1);
    const second = row(10n, 1, 0);
    expect([...newestCounted([second, first])]).toEqual([second]);
    const a = row(10n, 1, 0);
    const b = row(10n, 1, 1);
    expect([...newestCounted([b, a])]).toEqual([b]);
  });

  it('ignores excluded responses and keeps one per role and credential', () => {
    const counted = row(5n, 0, 0);
    const excludedNewer = row(9n, 0, 0, false);
    const other = row(1n, 0, 0, true, 'c2');
    expect(newestCounted([counted, excludedNewer, other])).toEqual(
      new Set([counted, other]),
    );
  });
});

describe('survey definitions', () => {
  const def = (name: keyof typeof CIP179_FIXTURES) => {
    const item = decodePayload(decodeCbor(fromHex(CIP179_FIXTURES[name])))
      .items[0];
    if (!item.ok) throw new Error('fixture');
    return item.value as Definition;
  };

  it('accepts the published definitions while their end epoch is ahead', () => {
    expect(
      definitionProblem(def('readme-multi-select-ranking'), 500),
    ).toBeNull();
    expect(definitionProblem(def('readme-external-points'), 500)).toBeNull();
  });

  it('refuses an end epoch that is not in the future, bad roles and bad constraints', () => {
    expect(definitionProblem(def('readme-multi-select-ranking'), 504)).toBe(
      'end_epoch_not_future',
    );
    const d = def('readme-multi-select-ranking');
    expect(definitionProblem({ ...d, eligibleRoles: [5] }, 1)).toBe(
      'invalid_roles',
    );
    expect(
      definitionProblem(
        {
          ...d,
          questions: [{ ...q.multi, minSelections: 3, maxSelections: 2 }],
        },
        1,
      ),
    ).toBe('invalid_question');
    expect(
      definitionProblem({ ...d, questions: [{ ...q.rank, maxRanked: 4 }] }, 1),
    ).toBe('invalid_question');
    expect(
      definitionProblem(
        { ...d, questions: [{ ...q.numeric, min: 9n, max: 1n }] },
        1,
      ),
    ).toBe('invalid_question');
    // An option count needs the external content document.
    expect(
      definitionProblem(
        { ...d, questions: [{ ...q.single, options: null }] },
        1,
      ),
    ).toBe('invalid_question');
  });
});

describe('native script proof', () => {
  const tx = {
    signers: new Set(['aa', 'bb']),
    invalidBefore: 100n,
    invalidHereafter: 200n,
  };
  it('evaluates signatures, thresholds and the validity interval', () => {
    expect(satisfies({ type: 'sig', keyHash: 'AA' }, tx)).toBe(true);
    expect(
      satisfies(
        {
          type: 'all',
          scripts: [
            { type: 'sig', keyHash: 'aa' },
            { type: 'sig', keyHash: 'cc' },
          ],
        },
        tx,
      ),
    ).toBe(false);
    expect(
      satisfies(
        {
          type: 'any',
          scripts: [
            { type: 'sig', keyHash: 'cc' },
            { type: 'sig', keyHash: 'bb' },
          ],
        },
        tx,
      ),
    ).toBe(true);
    expect(
      satisfies(
        {
          type: 'atLeast',
          required: 2,
          scripts: [
            { type: 'sig', keyHash: 'aa' },
            { type: 'sig', keyHash: 'bb' },
            { type: 'sig', keyHash: 'cc' },
          ],
        },
        tx,
      ),
    ).toBe(true);
    expect(satisfies({ type: 'before', slot: 200 }, tx)).toBe(true);
    expect(satisfies({ type: 'before', slot: 199 }, tx)).toBe(false);
    expect(satisfies({ type: 'after', slot: 100 }, tx)).toBe(true);
    expect(satisfies({ type: 'after', slot: 101 }, tx)).toBe(false);
    expect(
      satisfies({ type: 'after', slot: 1 }, { ...tx, invalidBefore: null }),
    ).toBe(false);
    expect(satisfies({ type: 'mystery' }, tx)).toBe(false);
  });
});
