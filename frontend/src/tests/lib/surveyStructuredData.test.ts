import { expect, test } from 'vitest';
import { surveySubject } from '@/lib/surveyStructuredData';
import { pageGraph } from '@/lib/webpageStructuredData';
import {
  surveyDetail,
  type SurveyPresentation,
} from '@/services/requests/surveyDetail';

const tx = 'ab'.repeat(32);
const id = `https://www.1694.io/cardano-governance-surveys/${tx}/3#survey`;
const anchor = { url: 'https://survey.example/content', hash: tx };
const question = (question_index: number, prompt: string | null) => ({
  question_index,
  type_tag: 1,
  required: true,
  prompt,
  options: ['Option yes', 'Option no'],
  option_count: 2,
});
const record = {
  tx_hash: tx,
  survey_index: 3,
  spec_version: 5,
  valid: true,
  status: 'open',
  title: ' Budget priorities ',
  description: 'Tell us where the next budget should go.',
  eligible_roles: [0],
  end_epoch: 620,
  closes_at: Date.UTC(2027, 0, 31, 21, 45) / 1000,
  submission_mode: 0,
  owner: null,
  source: 'cip179',
  linked_actions: [],
  content_anchor: null,
  cancellation: null,
  questions: [
    question(0, 'Should we fund audits?'),
    question(1, 'Which area comes first?'),
  ],
};
const unavailable: SurveyPresentation = { status: 'unavailable' };
const verified: SurveyPresentation = {
  status: 'verified',
  document: {
    title: 'Verified title',
    description: 'Verified description',
    questions: [
      { prompt: 'Verified first prompt', options: ['Option yes', 'Option no'] },
      { prompt: 'Verified second prompt', options: ['Option a', 'Option b'] },
    ],
  },
};

/** The survey a page publishes, read back from its JSON as a crawler does. */
function published(
  changes: Record<string, unknown> = {},
  presentation = unavailable,
) {
  const survey = surveyDetail.parse({ ...record, ...changes });
  const graph = pageGraph({
    locale: 'de',
    path: `/cardano-governance-surveys/${tx}/3`,
    indexable: true,
    name: 'Survey',
    inLanguage: null,
    mainEntity: surveySubject(survey, presentation),
  });
  return graph && JSON.parse(JSON.stringify(graph))['@graph'][1];
}

const complete = {
  '@type': 'CreativeWork',
  '@id': id,
  name: 'Budget priorities',
  description: 'Tell us where the next budget should go.',
  expires: '2027-01-31T21:45:00.000Z',
  hasPart: [
    { '@type': 'Question', position: 1, name: 'Should we fund audits?' },
    { '@type': 'Question', position: 2, name: 'Which area comes first?' },
  ],
};

test.each([
  ['open', {}],
  ['closed', { status: 'closed', final: true, answers_counted: 41 }],
  [
    'sealed',
    {
      status: 'sealed',
      submission_mode: 1,
      drand_round: 27_000_000,
      reveal_status: 'waiting',
      answers_received: 41,
    },
  ],
])(
  'a survey that is %s says what it asks and when it closes, and nothing about answers',
  (_, changes) => {
    expect(published(changes)).toStrictEqual(complete);
  },
);

test('a cancelled survey still says what it asked, without the closing date it never reached', () => {
  const { expires: _, ...cancelled } = complete;
  expect(published({ status: 'cancelled' })).toStrictEqual(cancelled);
  expect(published({ cancellation: { tx_hash: tx, slot: 1 } })).toStrictEqual(
    cancelled,
  );
});

test.each([
  ['invalid', { valid: false }],
  ['invalid by status', { status: 'invalid' }],
  ['invalid for a stated reason', { invalid_reason: 'malformed' }],
  ['unsupported', { status: 'unsupported' }],
  ['written for another version', { spec_version: 4 }],
])('a survey that is %s publishes nothing', (_, changes) => {
  expect(published(changes)).toBeNull();
});

test('verified document text replaces what the chain holds', () => {
  expect(published({ content_anchor: anchor }, verified)).toStrictEqual({
    ...complete,
    name: 'Verified title',
    description: 'Verified description',
    hasPart: [
      { '@type': 'Question', position: 1, name: 'Verified first prompt' },
      { '@type': 'Question', position: 2, name: 'Verified second prompt' },
    ],
  });
});

test.each(['mismatch', 'unavailable'] as const)(
  'no prompt is published while its document is %s',
  (status) => {
    const node = published({ content_anchor: anchor }, { status });
    expect(node).toMatchObject({ name: 'Budget priorities' });
    // The page shows "Question 1" there, even if the chain holds a prompt.
    expect(node).not.toHaveProperty('hasPart');
    expect(JSON.stringify(node)).not.toContain('Should we fund audits?');
  },
);

test('missing optional fields are left out, not published empty', () => {
  expect(
    published({
      title: null,
      description: '',
      closes_at: null,
      questions: [],
    }),
  ).toStrictEqual({ '@type': 'CreativeWork', '@id': id });
});

test('a question without a prompt is left out and the others keep their number', () => {
  const questions = [question(0, ' '), question(1, ' Which area? ')];
  expect(published({ questions }).hasPart).toStrictEqual([
    { '@type': 'Question', position: 2, name: 'Which area?' },
  ]);
});

test('a poll about a governance action is named after it, as its heading is', () => {
  const poll = {
    source: 'voting-center',
    content_anchor: anchor,
    action_ref: `${tx}#0`,
  };
  expect(
    published({ ...poll, action_title: 'Fund the treasury' }, verified).name,
  ).toBe('Fund the treasury');
  expect(published(poll, verified).name).toBe('Budget priorities');
});

test('a closing date beyond the calendar is left out', () => {
  expect(published({ closes_at: 9e15 })).not.toHaveProperty('expires');
});
