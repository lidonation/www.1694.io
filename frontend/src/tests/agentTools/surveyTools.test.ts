import { describe, expect, test } from 'vitest';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
// Recorded on 26 December 2026 from api.1694.io, and `openedSeal` from
// preview-api.1694.io. Figures and copies that no tool reads were cut. No survey
// was sealed and there was no GovTool poll that day: those answers are written
// from the API's contract.
import recorded from './fixtures/surveyResponses.json';
import { run, siteUrl } from './runRecorded';

const pages = `${siteUrl}/cardano-governance-surveys`;
const long = '"\\\n\u0001'.repeat(100);
type Json = Record<string, unknown>;
type Recorded = {
  detail: { data: Json };
  tally?: unknown;
  presentation?: unknown;
};

const idOf = ({ detail: { data } }: Recorded) =>
  `${data.tx_hash}/${data.survey_index}`;
/** The answers behind one survey, with changes to its record. */
const get = (
  survey: Recorded,
  { change = {}, input = {}, more = {} }: Record<string, Json> = {},
) => {
  const id = idOf(survey);
  return run(
    'get_survey',
    { id, ...input },
    {
      [`surveys/${id}`]: {
        ...survey.detail,
        data: { ...survey.detail.data, ...change },
      },
      ...(survey.tally ? { [`surveys/${id}/tally`]: survey.tally } : {}),
      ...(survey.presentation
        ? { [`surveys/${id}/presentation`]: survey.presentation }
        : {}),
      ...more,
    },
  );
};
const { platformPoll, netChangeLimit, heatmap, oldVersion, openedSeal } =
  recorded;
type Question = {
  number: number;
  prompt: string | null;
  type: string;
  answers?: Json[];
  optionValues?: string;
  options?: ({ label: string } & Json)[];
  optionsLeftOut?: number;
};
const questionsOf = (result?: Json) => result?.questions as Question[];

const govtoolPoll = {
  source: 'govtool',
  proposalId: '42',
  routeId: '69e21a177a2045bdd2281d1a',
  pollId: '7',
  title: 'A budget proposal',
  status: 'open',
  responses: 3,
};

describe('list_surveys', () => {
  test('gives short rows and says which results are final', async () => {
    const { result, requests } = await run(
      'list_surveys',
      {},
      { surveys: recorded.surveyList },
    );
    expect(result).toMatchObject({
      url: pages,
      source: 'on_chain',
      total: 13,
      page: 1,
      more: true,
      epoch: 676,
    });
    const rows = result?.surveys as Json[];
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      id: 'e19dd8d713e8088d9ff0334cfba57a1a46ff4a82f9a263ac64f8ff75aebfdec2/0',
      title: 'What would you most like to see at the next Cardano Summit?',
      status: 'closed',
      results: 'final',
      answers: 0,
      closesOn: '2026-09-26',
    });
    expect(rows[4]).toMatchObject({ status: 'open', results: 'partial' });
    expect(requests).toHaveLength(1);
  });

  test('sends the filters and ends with the surveys nobody can read', async () => {
    const { result, requests } = await run(
      'list_surveys',
      {
        query: ' fees ',
        status: 'open',
        role: 'stake_pool',
        sort: 'most_answers',
        page: 3,
      },
      { surveys: recorded.surveyList },
    );
    expect(requests[0].query).toEqual({
      q: 'fees',
      status: 'open',
      role: 1,
      order: 'answers',
      after: undefined,
    });
    expect(result).toMatchObject({
      more: false,
      surveys: [
        { title: null, status: 'unsupported', results: 'none' },
        { title: null, status: 'invalid', results: 'none' },
        { title: null, status: 'invalid', results: 'none' },
      ],
    });
  });

  test('follows the cursor of the API and then does not claim a total', async () => {
    const [row] = recorded.surveyList.data;
    const page = {
      ...recorded.surveyList,
      data: Array.from({ length: 100 }, () => row),
      next_cursor: 'v1.next',
    };
    const { result, requests } = await run(
      'list_surveys',
      { page: 21 },
      { surveys: page },
    );
    expect(requests.map(({ query }) => query?.after)).toEqual([
      undefined,
      'v1.next',
    ]);
    expect(result).toMatchObject({ page: 21, more: true });
    expect(result).not.toHaveProperty('total');
    expect(result?.surveys).toHaveLength(5);
  });

  test('stops when the cursor of the API never ends', async () => {
    const { outcome, requests } = await run(
      'list_surveys',
      {},
      { surveys: { ...recorded.surveyList, data: [], next_cursor: 'v1.next' } },
    );
    expect(outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
    expect(requests).toHaveLength(5);
  });

  test('lists the GovTool polls from their own route', async () => {
    const { result, requests } = await run(
      'list_surveys',
      { source: 'govtool_poll' },
      { 'surveys/govtool': { data: [govtoolPoll], next_cursor: null } },
    );
    expect(requests).toMatchObject([{ path: 'surveys/govtool' }]);
    expect(result).toEqual({
      url: `${pages}?source=govtool`,
      source: 'govtool_poll',
      total: 1,
      page: 1,
      more: false,
      surveys: [
        {
          id: '42',
          title: 'A budget proposal',
          status: 'open',
          results: 'partial',
          answers: 3,
        },
      ],
    });
  });

  test('fits a full page of long titles', async () => {
    const { result } = await run(
      'list_surveys',
      { page: 2 },
      {
        surveys: {
          ...recorded.surveyList,
          freshness: 'stale',
          data: recorded.surveyList.data.map((row) => ({
            ...row,
            title: long,
          })),
        },
      },
    );
    expect(result).toMatchObject({ stale: true });
    expect(result?.surveys).toHaveLength(5);
  });

  test('tells an empty list from a failed read', async () => {
    const none = { ...recorded.surveyList, data: [] };
    const empty = await run('list_surveys', {}, { surveys: none });
    expect(empty.result).toMatchObject({ total: 0, more: false, surveys: [] });
    const failed = await run('list_surveys', {});
    expect(failed.outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
  });
});

describe('get_survey', () => {
  test('gives a Voting Center poll with the words from its file', async () => {
    const { result } = await get(platformPoll);
    expect(result).toEqual({
      url: `${pages}/${idOf(platformPoll)}`,
      source: 'on_chain',
      title:
        'Stakeholders view on gov action [Withdraw ₳2,317,500 for Mithril Protocol continuous development and maintenance]',
      askedBy: '1694.io Voting Center',
      status: 'open',
      closesOn: '2027-01-04',
      roles: ['drep', 'stake_pool', 'committee', 'stakeholder'],
      answers: { received: 1, counted: 1 },
      results: {
        state: 'partial',
        reason:
          'Counted so far. Roles are checked again when the survey closes.',
      },
      actionId:
        '0d9a034453e6629bec902c7415452bdd65425d1fb33196dbda1d26b28bfa7955#0',
      epoch: 676,
      description: {
        text: 'Signal your position on this Cardano governance action.',
        cut: false,
      },
      questionCount: 1,
      questions: [
        {
          number: 1,
          prompt: 'What is your position on this governance action?',
          type: 'single_choice',
          answers: [{ role: 'stakeholder', answered: 1, skipped: 0 }],
          optionValues: 'answers',
          options: [
            { label: 'Yes', stakeholder: 0 },
            { label: 'No', stakeholder: 1 },
            { label: 'Abstain', stakeholder: 0 },
          ],
        },
      ],
    });
  });

  test.each([
    ['could not be read', new ToolError('unavailable')],
    ['is not the published one', { status: 'mismatch', document: null }],
    [
      'has other questions',
      {
        status: 'verified',
        document: { questions: [{ prompt: 'Other?', options: ['Yes'] }] },
      },
    ],
  ])('says so when the file with the words %s', async (_case, file) => {
    const { result } = await get(platformPoll, {
      more: { [`surveys/${idOf(platformPoll)}/presentation`]: file },
    });
    expect(result).toMatchObject({
      unavailable: ['wording'],
      questions: [
        {
          prompt: null,
          options: [
            { label: 'Option 1', stakeholder: 0 },
            { label: 'Option 2', stakeholder: 1 },
            { label: 'Option 3', stakeholder: 0 },
          ],
        },
      ],
    });
  });

  test('gives mean ratings and the figures of a numeric question', async () => {
    const { result } = await get(netChangeLimit, { input: { question: 1 } });
    expect(result).toMatchObject({
      status: 'closed',
      answers: { received: 6, counted: 4 },
      results: { state: 'final' },
      questionCount: 2,
    });
    expect(result?.results).not.toHaveProperty('reason');
    const [ratings] = questionsOf(result);
    expect(ratings).toMatchObject({
      type: 'rating',
      optionValues: 'mean_rating',
      answers: [{ role: 'drep', answered: 3, skipped: 1 }],
    });
    expect(ratings.options?.[0]).toEqual({
      label: 'Adoption & Ecosystem Growth',
      drep: 136.67,
    });
    const second = await get(netChangeLimit, { input: { question: 2 } });
    expect(second.result).not.toHaveProperty('description');
    expect(second.result).not.toHaveProperty('next');
    expect(questionsOf(second.result)).toEqual([
      {
        number: 2,
        prompt:
          'If you do not support categories: what should the total NCL be, in million ada?',
        type: 'numeric',
        answers: [
          {
            role: 'drep',
            answered: 1,
            skipped: 3,
            median: 270,
            lowest: 270,
            highest: 270,
          },
        ],
      },
    ]);
  });

  test('gives every question of a long survey once, by following next', async () => {
    const seen: Question[] = [];
    let next: unknown = 1;
    let calls = 0;
    while (next) {
      const { result } = await get(heatmap, { input: { question: next } });
      seen.push(...questionsOf(result));
      next = result?.next;
      calls += 1;
    }
    expect(seen.map(({ number }) => number)).toEqual(
      Array.from({ length: 24 }, (_none, at) => at + 1),
    );
    expect(calls).toBeLessThan(24);
    expect(seen.every(({ optionsLeftOut }) => !optionsLeftOut)).toBe(true);
    // One question of each type; their figures were read from the recording.
    expect(seen[0]).toMatchObject({
      type: 'ranking',
      optionValues: 'first_choices',
    });
    expect(seen[0].options?.slice(0, 2)).toMatchObject([
      { drep: 1 },
      { drep: 0 },
    ]);
    expect(seen[19]).toMatchObject({
      type: 'multi_select',
      answers: [{ role: 'drep', noneOfThese: 0 }],
    });
    expect(seen[22]).toMatchObject({ type: 'points', optionValues: 'points' });
    expect(seen[22].options?.map(({ drep }) => drep)).toEqual([
      22, 0, 15, 25, 18, 10, 10,
    ]);
    expect(seen[18]).toMatchObject({ optionValues: 'median_rating' });
  });

  test('names a median rating by its label when the scale has labels', async () => {
    const [question] = heatmap.detail.data.questions.slice(18, 19);
    const labels = ['None', 'Some', 'Good', 'Best'];
    const { result } = await get(heatmap, {
      change: {
        questions: [{ ...question, spec: { scale: { labels } } }],
      },
    });
    expect(questionsOf(result)[0].options?.[0]).toMatchObject({ drep: 'Best' });
  });

  test('keeps the options with the most answers when not all fit', async () => {
    const [question] = netChangeLimit.detail.data.questions;
    const options = Array.from({ length: 300 }, (_none, at) => `${at} ${long}`);
    const { result } = await get(netChangeLimit, {
      change: {
        title: long,
        description: long,
        owner_name: long,
        questions: [
          {
            ...question,
            type_tag: 1,
            prompt: long,
            options,
            option_count: 300,
          },
        ],
      },
      more: {
        [`surveys/${idOf(netChangeLimit)}/tally`]: {
          data: {
            phase: 'final',
            roles: [0, 1, 2, 3, 4].map((role) => ({
              role,
              questions: [
                {
                  question_index: 0,
                  type_tag: 1,
                  answered: 100_000,
                  abstain: 100_000,
                  figures: { option_counts: { 299: 9_000 - role, 7: 5 } },
                },
              ],
            })),
          },
        },
      },
    });
    const [shown] = questionsOf(result);
    const kept = shown.options ?? [];
    expect(kept.map(({ label }) => label.split(' ')[0])).toContain('299');
    expect(shown.optionsLeftOut).toBe(300 - kept.length);
    expect(result).not.toHaveProperty('description');
  });

  test('reads a question that declares billions of options', async () => {
    const [question] = netChangeLimit.detail.data.questions;
    const { result } = await get(netChangeLimit, {
      change: {
        questions: [
          {
            ...question,
            type_tag: 1,
            options: null,
            option_count: 4_294_967_295,
          },
        ],
      },
      more: {
        [`surveys/${idOf(netChangeLimit)}/tally`]: {
          data: {
            phase: 'final',
            roles: [
              {
                role: 0,
                questions: [
                  {
                    question_index: 0,
                    type_tag: 1,
                    answered: 2,
                    abstain: 0,
                    figures: { option_counts: { 4_000_000_000: 2 } },
                  },
                ],
              },
            ],
          },
        },
      },
    });
    const [shown] = questionsOf(result);
    const kept = shown.options ?? [];
    expect(kept.at(-1)).toEqual({ label: 'Option 4000000001', drep: 2 });
    expect(shown.optionsLeftOut).toBe(4_294_967_295 - kept.length);
  });

  test('gives a cancelled survey the words from its file', async () => {
    const { result, requests } = await get(platformPoll, {
      change: { cancellation: { tx_hash: 'a'.repeat(64), slot: 1 } },
    });
    expect(result).toMatchObject({
      status: 'cancelled',
      results: { state: 'none' },
      questions: [
        {
          prompt: 'What is your position on this governance action?',
          options: [{ label: 'Yes' }, { label: 'No' }, { label: 'Abstain' }],
        },
      ],
    });
    expect(requests.map(({ path }) => path)).not.toContain(
      `surveys/${idOf(platformPoll)}/tally`,
    );
  });

  describe('sealed answers', () => {
    const sealed = {
      status: 'sealed',
      reveal_status: 'waiting',
      final: false,
      answers_counted: 0,
      end_epoch: 9_999,
    };

    test.each([
      ['waiting', /encrypted, and open after the survey closes/],
      ['opening', /are being opened/],
      ['drand_unavailable', /cannot be reached now/],
      ['unsupported_chain', /cannot open/],
    ])('has no tally while %s, and says why', async (reveal_status, reason) => {
      const { result, requests } = await get(openedSeal, {
        change: { ...sealed, reveal_status },
      });
      expect(result).toMatchObject({
        results: { state: 'sealed', reason: expect.stringMatching(reason) },
        answers: { received: 2, counted: 0 },
      });
      expect(questionsOf(result)).toEqual([
        {
          number: 1,
          prompt: 'Choose between these options',
          type: 'single_choice',
          options: [{ label: 'alpha' }, { label: 'beta' }],
        },
      ]);
      expect(requests).toHaveLength(1);
    });

    test('drops the figures of a tally that says it is sealed', async () => {
      const { result } = await get(openedSeal, {
        more: {
          [`surveys/${idOf(openedSeal)}/tally`]: {
            data: { ...openedSeal.tally.data, phase: 'sealed' },
          },
        },
      });
      expect(result?.results).toMatchObject({ state: 'sealed' });
      expect(questionsOf(result)[0]).not.toHaveProperty('answers');
    });

    test('has a tally once they are opened', async () => {
      const { result } = await get(openedSeal);
      expect(result?.results).toEqual({ state: 'final' });
      expect(questionsOf(result)[0].options).toEqual([
        { label: 'alpha', stakeholder: 1 },
        { label: 'beta', stakeholder: 1 },
      ]);
    });

    test('reads as sealed in the list', async () => {
      const row = { ...openedSeal.detail.data, ...sealed };
      const { result } = await run(
        'list_surveys',
        {},
        { surveys: { ...recorded.surveyList, data: [row] } },
      );
      expect(result?.surveys).toMatchObject([
        { status: 'sealed', results: 'sealed' },
      ]);
    });
  });

  test('says that a closed survey is still being checked', async () => {
    const { result } = await get(netChangeLimit, {
      change: { final: false },
      more: {
        [`surveys/${idOf(netChangeLimit)}/tally`]: {
          data: { ...netChangeLimit.tally.data, phase: 'provisional' },
        },
      },
    });
    expect(result?.results).toEqual({
      state: 'partial',
      reason: expect.stringMatching(/closed.*still being checked/),
    });
  });

  test.each([
    [
      'cancelled',
      { cancellation: { tx_hash: 'a'.repeat(64), slot: 1 } },
      /owner cancelled/,
    ],
    [
      'invalid',
      { valid: false, invalid_reason: 'invalid_roles' },
      /not valid.*invalid roles/,
    ],
    [
      'invalid',
      {
        valid: false,
        invalid_reason: 'invalid_question',
        questions: [
          { ...netChangeLimit.detail.data.questions[0], type_tag: 9 },
        ],
      },
      /not valid.*an invalid question/,
    ],
  ])('gives no results of a survey that is %s', async (status, change, why) => {
    const { result, requests } = await get(netChangeLimit, { change });
    expect(result).toMatchObject({
      status,
      results: { state: 'none', reason: expect.stringMatching(why) },
    });
    expect(questionsOf(result)[0]).not.toHaveProperty('answers');
    expect(requests).toHaveLength(1);
  });

  test('names a survey of a version it cannot read', async () => {
    const { result } = await get(oldVersion);
    expect(result).toMatchObject({
      title: null,
      status: 'unsupported',
      results: { state: 'none' },
      questionCount: 0,
      questions: [],
    });
  });

  test('still gives the questions when the tally could not be read', async () => {
    const { result } = await get({ detail: netChangeLimit.detail });
    expect(result).toMatchObject({ unavailable: ['results'] });
    expect(result).not.toHaveProperty('results');
    expect(questionsOf(result)[0]).not.toHaveProperty('answers');
  });

  test('gives a GovTool poll as one question for DReps', async () => {
    const path = 'surveys/govtool/proposals/42';
    const answers = {
      [path]: { ...govtoolPoll, answerPath: '/not/passed/on' },
      [`${path}/tally`]: { kind: 'registry', yes: 2, no: 1 },
    };
    const { result } = await run('get_survey', { id: '42' }, answers);
    expect(result).toEqual({
      url: `${siteUrl}/cardano-governance-proposals/${govtoolPoll.routeId}`,
      source: 'govtool_poll',
      title: 'A budget proposal',
      status: 'open',
      roles: ['drep'],
      answers: { received: 3, counted: 3 },
      results: {
        state: 'partial',
        reason: 'Counted so far. DReps can still answer.',
      },
      questionCount: 1,
      questions: [
        {
          number: 1,
          prompt:
            'Should this proposal be included in the next Cardano budget?',
          type: 'single_choice',
          optionValues: 'answers',
          options: [
            { label: 'Yes', drep: 2 },
            { label: 'No', drep: 1 },
          ],
        },
      ],
    });
  });

  test('takes an ID as a page address or a chain reference has it', async () => {
    const id = idOf(platformPoll);
    for (const written of [
      id.replace('/', '#'),
      id.replace('/', '%23').toUpperCase(),
    ]) {
      const { outcome } = await get(platformPoll, { input: { id: written } });
      expect(outcome.status).toBe('ok');
    }
  });

  test('refuses a question the survey does not have', async () => {
    const { outcome } = await get(netChangeLimit, { input: { question: 3 } });
    expect(outcome).toMatchObject({
      status: 'error',
      error: {
        code: 'invalid_input',
        message: 'This survey has no question 3. It has 2.',
      },
    });
  });

  test('tells a missing survey from one that could not be read', async () => {
    const more = (answer: ToolError) => ({
      more: { [`surveys/${idOf(platformPoll)}`]: answer },
    });
    const missing = await get(platformPoll, more(new ToolError('not_found')));
    expect(missing.outcome).toEqual({ status: 'not_found' });
    const failed = await get(platformPoll, more(new ToolError('timeout')));
    expect(failed.outcome).toMatchObject({
      status: 'error',
      error: { code: 'timeout' },
    });
  });

  test('never passes on who answered or an address', async () => {
    for (const survey of [platformPoll, netChangeLimit, heatmap]) {
      const { result } = await get(survey);
      const written = JSON.stringify(result);
      expect(written.length).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
      expect(written).not.toContain(survey.detail.data.owner.hash);
    }
  });
});
