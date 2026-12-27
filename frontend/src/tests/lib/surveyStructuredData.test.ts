import { createTranslator } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { locales } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { surveyDataset, surveySubject } from '@/lib/surveyStructuredData';
import { pageGraph } from '@/lib/webpageStructuredData';
import {
  surveyDetail,
  type SurveyPresentation,
} from '@/services/requests/surveyDetail';
import type en from '../../../messages/en.json';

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

const api = 'https://api.example';
const files = `${api}/surveys/${tx}/3`;

beforeEach(() => vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', api));
afterEach(() => vi.unstubAllEnvs());

const text = (title: string) => ({
  name: `Results of ${title}`,
  description: `Every response to ${title}, compiled into files.`,
});
function dataset(
  changes: Record<string, unknown> = {},
  presentation = unavailable,
) {
  return surveyDataset(
    surveyDetail.parse({ ...record, ...changes }),
    presentation,
    text,
  );
}
const download = (contentUrl: string) => ({
  '@type': 'DataDownload',
  encodingFormat: 'text/csv',
  contentUrl,
});
const completeDataset = {
  '@type': 'Dataset',
  '@id': id.replace('#survey', '#dataset'),
  ...text('Budget priorities'),
  license: 'https://creativecommons.org/publicdomain/zero/1.0/',
  isBasedOn: { '@id': id },
  distribution: [
    download(`${files}/responses.csv`),
    download(`${files}/tally.csv`),
  ],
};
const sealed = {
  status: 'sealed',
  submission_mode: 1,
  drand_round: 27_000_000,
};

test.each([
  ['with answers', { answers_received: 41, answers_counted: 40 }],
  ['with no answers yet', { answers_received: 0, answers_counted: 0 }],
  ['whose sealed answers were opened', { ...sealed, reveal_status: 'opened' }],
])('a survey %s offers each file of its page as a dataset', (_, changes) => {
  expect(dataset(changes)).toStrictEqual(completeDataset);
});

// The API refuses a count by stake it cannot read (503), so none is published.
test.each([[[0, 1, 3]], [[2, 4]], [null]])(
  'the tally is the plain count, whoever may answer: %j',
  (eligible_roles) => {
    expect(dataset({ eligible_roles })).toStrictEqual(completeDataset);
  },
);

test.each([
  ['by status', { status: 'cancelled' }],
  ['by its transaction', { cancellation: { tx_hash: tx, slot: 1 } }],
])('a survey cancelled %s has responses but no tally', (_, changes) => {
  expect(dataset(changes)?.distribution).toStrictEqual([
    download(`${files}/responses.csv`),
  ]);
});

test.each([
  ['sealed', sealed],
  ['sealed by its mode', { submission_mode: 1 }],
  ['waiting for its reveal', { reveal_status: 'waiting' }],
  [
    'closed without a reveal',
    { ...sealed, status: 'closed', reveal_status: 'drand_unavailable' },
  ],
  ['sealed and cancelled', { ...sealed, status: 'cancelled' }],
  ['unsupported', { status: 'unsupported' }],
  ['written for another version', { spec_version: 4 }],
  ['invalid', { valid: false }],
  // Google requires a name, and "Untitled survey" is never published.
  ['untitled', { title: ' ' }],
])('a survey that is %s has no dataset', (_, changes) => {
  expect(dataset(changes)).toBeNull();
});

test('the dataset is named after the heading', () => {
  expect(dataset({ content_anchor: anchor }, verified)).toMatchObject(
    text('Verified title'),
  );
});

test.each(locales.variants)(
  'the %s description names the survey and is long enough for Google',
  async (locale) => {
    const t = createTranslator({
      locale,
      messages: (await getLocaleMessages(locale)) as typeof en,
      namespace: 'surveyDetail',
    });
    // The shortest title there can be; Google asks for 50 characters.
    const description = t('datasetDescription', { title: '§' });
    expect(description).toContain('§');
    expect(description.length).toBeGreaterThanOrEqual(50);
    expect(t('datasetName', { title: '§' })).toContain('§');
  },
);
