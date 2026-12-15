import { describe, expect, test, vi } from 'vitest';
import { csvLine } from '../voting-center/record-csv';
import type { SurveyDetail, SurveyResponse } from './gateway-surveys';
import {
  surveyResponseHeader,
  surveyResponseRows,
  surveyTallyCsv,
} from './survey-export-csv';
import {
  publicResponse,
  responseReasons,
  responseStatus,
} from './survey-response-record';
import { surveyResponsePage } from './survey-response-page';

const survey: SurveyDetail = {
  tx_hash: 'a'.repeat(64),
  survey_index: 0,
  spec_version: 5,
  slot: 1,
  submission_mode: 0,
  end_epoch: 10,
  valid: true,
  owner: null,
  eligible_roles: [0],
  linked_actions: [],
  content_anchor: null,
  cancellation: null,
  questions: [
    {
      question_index: 0,
      type_tag: 1,
      prompt: '=Heading,\nsecond line',
      required: true,
      option_count: 1,
      options: ['First'],
    },
  ],
};
const answer: SurveyResponse = {
  slot: 8,
  tx_index: 2,
  response_index: 0,
  counted: true,
  is_latest: true,
  role: 0,
  credential: { kind: 0, hash: 'b'.repeat(56) },
  answers: [{ tag: 1, question: 0, option: 0 }],
};
const page = (data: SurveyResponse[], next_cursor: string | null = null) => ({
  data,
  next_cursor,
  slot: 99,
  epoch: 11,
  freshness: 'current' as const,
});

const upstreamReasons =
  'malformed unsupported_version self_reference survey_not_found survey_invalid survey_cancelled after_end_epoch role_not_eligible answer_shape_mismatch duplicate_question unknown_question wrong_answer_tag invalid_option selection_count numeric_out_of_range numeric_step points_budget rating_out_of_scale rating_incomplete missing_required no_proof role_not_held sealed_not_revealed sealed_unreadable role_lost_at_end_epoch'.split(
    ' ',
  );

describe('public response records', () => {
  test('covers every reason in gateway decide.rs, including the reveal reason', () => {
    expect(Object.keys(responseReasons).sort()).toEqual(upstreamReasons.sort());
    expect(
      Object.values(responseReasons).every((words) => words.includes(' ')),
    ).toBe(true);
  });
  test('groups statuses and never ties unreadable answers to a respondent', () => {
    expect(responseStatus(answer)).toBe('counted');
    expect(
      responseStatus({ ...answer, counted: false, is_latest: false }),
    ).toBe('replaced');
    for (const [reason, status] of [
      ['no_proof', 'notCounted'],
      ['sealed_not_revealed', 'sealed'],
      ['role_lost_at_end_epoch', 'excludedAtClose'],
    ]) {
      expect(
        responseStatus({ ...answer, counted: false, exclusion_reason: reason }),
      ).toBe(status);
    }
    for (const reason of upstreamReasons.filter((key) =>
      [
        'malformed',
        'unsupported_version',
        'self_reference',
        'survey_not_found',
        'survey_invalid',
      ].includes(key),
    )) {
      expect(
        publicResponse({ ...answer, exclusion_reason: reason }, survey),
      ).toMatchObject({
        status: 'unreadable',
        credential: null,
        role: null,
        answers: null,
        rationale: null,
      });
    }
  });
  test('only the newest valid answer contributes to the tally', async () => {
    const older = { ...answer, is_latest: false };
    const first = page([older, { ...answer, slot: 9 }]);
    const responsePage = vi.fn().mockResolvedValue(first);
    for (const [status, slot] of [
      ['replaced', 8],
      ['counted', 9],
    ] as const) {
      const result = await surveyResponsePage({ responsePage }, survey, {
        status,
      });
      expect(responsePage).toHaveBeenLastCalledWith(survey.tx_hash, 0, {
        counted: 'true',
      });
      expect(result.data.map((row) => row.slot)).toEqual([slot]);
    }
    const rows = surveyResponseRows(
      { responsePage },
      survey,
      first,
      survey.questions,
    );
    const exported = [];
    for await (const row of rows) exported.push(row.slice(9, 11));
    expect(exported).toEqual([
      [false, 'replaced'],
      [true, 'counted'],
    ]);
  });
  test('reason filtering fills a page across upstream cursors without losing the remainder', async () => {
    const excluded = (index: number) => ({
      ...answer,
      response_index: index,
      counted: false,
      exclusion_reason: 'no_proof',
    });
    const responsePage = vi
      .fn()
      .mockResolvedValueOnce(
        page(
          [answer, ...Array.from({ length: 99 }, (_, i) => excluded(i + 1))],
          'second',
        ),
      )
      .mockResolvedValue(page([excluded(100), excluded(101)]));
    const first = await surveyResponsePage({ responsePage }, survey, {
      reason: 'no_proof',
    });
    expect(first.data).toHaveLength(100);
    expect(first.next_cursor).toBe('1:second');
    const last = await surveyResponsePage({ responsePage }, survey, {
      reason: 'no_proof',
      after: first.next_cursor ?? undefined,
    });
    expect(last.data.map((row) => row.response_index)).toEqual([101]);
    expect(last.next_cursor).toBeNull();
  });
});

describe('CSV', () => {
  test('escapes dynamic headings and emits only a hash for a concealed answer', async () => {
    const responsePage = vi.fn();
    expect(csvLine(surveyResponseHeader(survey.questions))).toContain(
      `"'=Heading,\nsecond line"`,
    );
    const sealed = {
      ...survey,
      submission_mode: 1,
      reveal_status: 'waiting' as const,
    };
    const concealed = {
      ...answer,
      counted: false,
      exclusion_reason: 'sealed_not_revealed',
      sealed_answers: 'aabb',
    };
    const rows = surveyResponseRows(
      { responsePage },
      sealed,
      page([concealed]),
      sealed.questions,
    );
    const row = (await rows.next()).value;
    expect(row?.[15]).toMatch(/^[a-f0-9]{64}$/);
    expect(row?.[16]).toBeNull();
    expect(JSON.stringify(row)).not.toContain('First');
    expect(JSON.stringify(row)).not.toContain('"aabb"');
  });
  test('streams 5,000 responses one upstream page at a time', async () => {
    const fixture = Array.from({ length: 100 }, () => answer);
    let read = 1;
    const responsePage = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(page(fixture, ++read === 50 ? null : `page${read}`)),
      );
    let count = 0;
    for await (const row of surveyResponseRows(
      { responsePage },
      survey,
      page(fixture, 'page1'),
      survey.questions,
    )) {
      expect(read).toBe(Math.floor(count++ / 100) + 1);
      expect(row[16]).toContain('"index":0,"label":"First"');
    }
    expect(count).toBe(5000);
    expect(responsePage).toHaveBeenCalledTimes(49);
  });
  test('tally emits the chosen measure and snapshot epoch with exact shares', () => {
    const weighting = {
      measure: 'stake' as const,
      epoch: 10,
      shares: [{ option: 0, share: { numerator: '1', denominator: '3' } }],
      source: 'drep_voting_power' as const,
      live: false,
    };
    const stream = surveyTallyCsv(
      {
        phase: 'final',
        answers_received: 2,
        answers_counted: 1,
        replaced: 1,
        exclusion_counts: {},
        roles: [
          {
            role: 0,
            answered: 1,
            sealed_answers_received: 0,
            weighted: true,
            questions: [
              {
                question_index: 0,
                type_tag: 1,
                answered: 1,
                abstain: 0,
                figures: { option_counts: [1] },
                weighting,
              },
            ],
          },
        ],
      },
      'ref',
      'stake',
    );
    expect(stream.next().value).toContain(
      '1694.io stake weighted figures (epoch 10)',
    );
    expect(stream.next().value).toContain('""denominator"":""3""');
  });
});
