import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import messages from '../../../../messages/en.json';
import { SurveyResults } from '@/components/surveys/SurveyResults';
import { settings } from '@/lib/settings/service';
import { chartViewSetting } from '@/lib/settings/definitions';
import { surveyDataset } from '@/lib/surveyStructuredData';
import { getSurveyTally } from '@/services/requests/getSurveyTally';
import { surveyDetail } from '@/services/requests/surveyDetail';

beforeEach(() => settings.reset(chartViewSetting));

vi.mock('@/services/requests/getSurveyTally', async (original) => ({
  ...(await original<typeof import('@/services/requests/getSurveyTally')>()),
  getSurveyTally: vi.fn(),
}));
const read = vi.mocked(getSurveyTally);
const tx = 'a'.repeat(64);
const survey = {
  tx_hash: tx,
  survey_index: 0,
  spec_version: 5,
  valid: true,
  end_epoch: 100,
  eligible_roles: [0, 3],
  cancellation: null,
  questions: [
    { question_index: 0, prompt: 'Where next?', options: ['East', 'West'] },
  ],
};
const tally = {
  epoch: 100,
  data: {
    phase: 'provisional' as const,
    answers_counted: 5,
    answers_received: 6,
    exclusion_counts: {},
    roles: [
      {
        role: 0,
        answered: 3,
        sealed_answers_received: 3,
        questions: [
          {
            question_index: 0,
            type_tag: 1,
            answered: 3,
            abstain: 0,
            figures: { option_counts: { 0: 2, 1: 1 } },
          },
        ],
      },
      {
        role: 3,
        answered: 2,
        sealed_answers_received: 2,
        questions: [
          {
            question_index: 0,
            type_tag: 1,
            answered: 1,
            abstain: 1,
            figures: { option_counts: { 0: 1 } },
          },
        ],
      },
    ],
  },
};
function show(
  overrides: Partial<Parameters<typeof SurveyResults>[0]['survey']> = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={client}>
        <SurveyResults
          survey={{ ...survey, ...overrides }}
          options={(index) => <p>Options as asked: {index}</p>}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return client;
}

const row = (name: RegExp) => within(screen.getByRole('row', { name }));
const tallyLink = { name: /Download tally CSV/i };
const openCounting = () =>
  fireEvent.click(
    screen.getByRole('heading', { name: 'How answers are counted' }),
  );

test('leads with the result in words, then one row per role that answered', async () => {
  read.mockReset().mockResolvedValue(tally);
  show({ eligible_roles: [0, 1, 2, 3] });
  expect(
    await screen.findByText('“East” leads among DReps and stakeholders.'),
  ).toBeVisible();
  expect(read).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading', { name: 'Where next?' })).toBeVisible();
  const table = within(screen.getByRole('table', { name: 'Choice results' }));
  expect(
    table.getAllByRole('columnheader').map((cell) => cell.textContent),
  ).toEqual(['Role', 'East', 'West']);
  expect(row(/^DReps/).getByRole('cell', { name: '66.7% 2' })).toBeVisible();
  expect(row(/^Stakeholders/).getByText(/1 abstained/)).toBeVisible();
  expect(table.getAllByRole('rowheader')).toHaveLength(2);
  expect(
    screen.getByText(
      'No answers counted from stake pools and committee members.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
});

test.each([
  [
    [
      [2, 1],
      [0, 1],
    ],
    '“East” leads among DReps. “West” leads among stakeholders.',
  ],
  [
    [
      [1, 1],
      [1, 0],
    ],
    'Tied among DReps. “East” leads among stakeholders.',
  ],
  [
    [
      [0, 0],
      [0, 1],
    ],
    'One answer counted: “West”.',
  ],
])('says who leads for %j', async (counts, lead) => {
  read.mockReset().mockResolvedValue({
    ...tally,
    data: {
      ...tally.data,
      roles: tally.data.roles.map((role, i) => {
        const [east, west] = counts[i];
        return {
          ...role,
          questions: [
            {
              ...role.questions[0],
              answered: east + west,
              abstain: 0,
              figures: { option_counts: { 0: east, 1: west } },
            },
          ],
        };
      }),
    },
  });
  show();
  expect(await screen.findByText(lead)).toBeVisible();
});

test('names no leader when the answers weigh nothing', async () => {
  const [drep] = tally.data.roles;
  const weighting = {
    epoch: 99,
    live: true,
    measure: 'stake' as const,
    source: 'drep_voting_power' as const,
    shares: [
      { option: 0, share: null },
      { option: 1, share: null },
    ],
  };
  read.mockReset().mockResolvedValue({
    ...tally,
    data: {
      ...tally.data,
      roles: [
        {
          ...drep,
          weighted: true,
          questions: [{ ...drep.questions[0], weighting }],
        },
      ],
    },
  });
  show({ eligible_roles: [0] });
  expect(await screen.findByRole('cell', { name: '0% 2 of 3' })).toBeVisible();
  expect(screen.queryByText(/leads|Tied|No answers/)).not.toBeInTheDocument();
});

test('keeps the chart when the options would not fit as columns', async () => {
  read.mockReset().mockResolvedValue(tally);
  show({
    questions: [
      {
        ...survey.questions[0],
        options: ['A much longer option than a column can hold', 'West'],
      },
    ],
  });
  const drep = within(await screen.findByRole('region', { name: 'DReps' }));
  expect(drep.getByText(/2 · 66.7%/)).toBeVisible();
  fireEvent.click(drep.getByRole('button', { name: 'Show as table' }));
  expect(drep.getByText(/2 · 66.7%/)).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Show answer rate and spread' }),
  );
  expect(screen.getByText('80%')).toBeVisible();
});

test.each([
  ['waiting', 'Sealed answers are waiting to open'],
  ['opening', 'Opening the sealed answers'],
  ['drand_unavailable', 'Drand is unavailable'],
  ['unsupported_chain', 'This Drand chain is unsupported'],
] as const)(
  'never reveals figures in the %s state',
  async (reveal_status, title) => {
    read.mockReset().mockResolvedValue(tally);
    show({ submission_mode: 1, reveal_status });
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.queryByText('Where next?')).not.toBeInTheDocument();
    expect(screen.queryByText('Answer rate')).not.toBeInTheDocument();
    expect(
      screen.queryByText('No answers counted yet'),
    ).not.toBeInTheDocument();
  },
);

test.each([
  ['provisional', 100, 'Counted so far · provisional'],
  ['provisional', 101, 'Closed · not yet final'],
  ['final', 101, 'Final · roles re-checked at the end of epoch 100'],
] as const)('shows %s at epoch %s accurately', async (phase, epoch, copy) => {
  read.mockReset().mockResolvedValue({
    ...tally,
    epoch,
    data: {
      ...tally.data,
      phase,
      exclusion_counts: { role_lost_at_end_epoch: 1 },
    },
  });
  show();
  expect(await screen.findByText(new RegExp(copy))).toBeVisible();
  if (phase === 'final') {
    openCounting();
    expect(screen.getByText(/1 answer excluded at the close/)).toBeVisible();
  }
});

test.each([
  [{ spec_version: 4 }, 'This survey version is unsupported'],
  [{ status: 'unsupported' }, 'This survey version is unsupported'],
  [{ status: 'invalid' }, 'This survey is not valid'],
  [{ cancellation: { valid: true } }, 'This survey was cancelled'],
] as const)('withholds the tally for %j', (survey, title) => {
  read.mockReset();
  show(survey);
  expect(screen.getByText(title)).toBeInTheDocument();
  expect(read).not.toHaveBeenCalled();
});

test('omits inconsistent shares without hiding other roles', async () => {
  const response = structuredClone(tally);
  response.data.roles[0].questions[0].figures.option_counts[0] = 4;
  read.mockReset().mockResolvedValue(response);
  show();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show answer rate and spread' }),
  );
  expect(screen.getByText('East 100%')).toBeVisible();
  expect(screen.queryByText('East 133.3%')).not.toBeInTheDocument();
});

test('labels ranked comparisons from the first usable role', async () => {
  const roles = tally.data.roles.map((row) => ({
    ...row,
    questions: row.questions.map((q) => ({
      ...q,
      type_tag: 3,
      figures:
        row.role === 0
          ? {}
          : {
              first_preferences: { 0: 1 },
              ranked_by: { 0: 1 },
              pairwise: {},
            },
    })),
  }));
  read
    .mockReset()
    .mockResolvedValue({ ...tally, data: { ...tally.data, roles } });
  show();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show answer rate and spread' }),
  );
  expect(screen.getByText('East 100%')).toBeVisible();
  expect(
    screen.getByText(/Response mix by role · First preferences/),
  ).toBeVisible();
});

test('honours sealed status even without optional reveal metadata', async () => {
  read.mockReset().mockResolvedValue(tally);
  show({ status: 'sealed' });
  expect(await screen.findByText(/DReps · 3 sealed answers/)).toBeVisible();
  expect(screen.queryByText('Where next?')).not.toBeInTheDocument();
});

test('names the only question and its options before anyone answers', async () => {
  read.mockReset().mockResolvedValue({
    ...tally,
    data: { ...tally.data, answers_counted: 0, answers_received: 0, roles: [] },
  });
  show();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading survey results',
  );
  expect(await screen.findByText('No answers counted yet')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Where next?' })).toBeVisible();
  expect(screen.getByText('Options as asked: 0')).toBeVisible();
  expect(screen.queryByText(/counted from/)).not.toBeInTheDocument();
});

test('does not present a gateway failure as an empty tally', async () => {
  read.mockReset().mockRejectedValue(new Error('unavailable'));
  show();
  expect(
    await screen.findByText('Survey results are unavailable'),
  ).toBeInTheDocument();
  expect(screen.queryByText('No answers counted yet')).not.toBeInTheDocument();
});

test('opens by stake, with the bar and finding on the weighted share and the count beside it', async () => {
  const [drep, stakeholder] = tally.data.roles;
  const weighted = {
    epoch: 99,
    live: true,
    measure: 'stake' as const,
    source: 'drep_voting_power' as const,
    shares: [
      {
        option: 0,
        share: {
          numerator: '900719925474099300',
          denominator: '1000799917193443667',
        },
      },
    ],
  };
  read.mockReset().mockImplementation(async (_tx, _index, count) =>
    count !== 'stake'
      ? tally
      : {
          ...tally,
          data: {
            ...tally.data,
            roles: [
              {
                ...drep,
                weighted: true,
                questions: [{ ...drep.questions[0], weighting: weighted }],
              },
              {
                ...stakeholder,
                weighted: true,
                questions: [
                  { ...stakeholder.questions[0], weighting: weighted },
                ],
              },
            ],
          },
        },
  );
  show();
  expect(await screen.findByRole('link', tallyLink)).toHaveAttribute(
    'href',
    expect.stringMatching(/\/tally\.csv\?count=stake$/),
  );
  expect(screen.getByRole('radio', { name: 'By stake' })).toBeChecked();
  expect(read).toHaveBeenCalledExactlyOnceWith(
    tx,
    0,
    'stake',
    expect.any(AbortSignal),
  );
  expect(screen.getAllByText(/By stake at epoch 99/)).toHaveLength(1);
  const drepRow = row(/^DReps/);
  expect(drepRow.getByRole('cell', { name: '90% 2 of 3' })).toBeVisible();
  const bar = screen
    .getByRole('row', { name: /^DReps/ })
    .querySelector('svg rect')!;
  expect(Number(bar.getAttribute('width'))).toBeCloseTo(90, 0);
  const stakeholderRow = row(/^Stakeholders/);
  expect(stakeholderRow.getByRole('cell', { name: '100% 1' })).toBeVisible();
  expect(
    screen.getByText(
      'Stakeholders: Weighting is not available for these answers.',
    ),
  ).toBeVisible();

  fireEvent.click(screen.getByRole('radio', { name: 'One per credential' }));
  expect(
    await screen.findByRole('cell', { name: '66.7% 2' }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/By stake at epoch/)).not.toBeInTheDocument();
  expect(screen.getByRole('link', tallyLink)).toHaveAttribute(
    'href',
    expect.stringMatching(/\/tally\.csv$/),
  );
});

test.each([
  ['when it is chosen', [0, 3], false],
  ['by itself when stake cannot be read', [0, 3], true],
  ['by itself when no role has stake', [2], false],
])(
  'the plain tally file, offered %s, is the one the dataset gives',
  async (_, eligible_roles, refused) => {
    read.mockReset().mockImplementation(async (_tx, _index, count) => {
      if (refused && count === 'stake') throw new Error('503');
      return tally;
    });
    show({ eligible_roles });
    await screen.findByRole('link', tallyLink);
    openCounting();
    const plain = screen.getByRole('radio', { name: 'One per credential' });
    if (eligible_roles.includes(0) && !refused) fireEvent.click(plain);
    expect(plain).toBeChecked();
    const link = await screen.findByRole('link', tallyLink);
    const dataset = surveyDataset(
      surveyDetail.parse({
        ...survey,
        eligible_roles,
        title: 'Where next?',
        closes_at: null,
        submission_mode: 0,
        owner: null,
        source: 'cip179',
        linked_actions: [],
        content_anchor: null,
        questions: [],
      }),
      { status: 'unavailable' },
      () => ({ name: 'Results', description: 'Results' }),
    );
    expect(dataset?.distribution).toContainEqual(
      expect.objectContaining({ contentUrl: link.getAttribute('href') }),
    );
    const licence = screen.getByRole('link', { name: /CC0 1\.0/ });
    expect(licence).toBeVisible();
    expect(licence).toHaveAttribute('href', dataset?.license);
  },
);

test('shows the plain count when stake cannot be read, and the failure only when asked for', async () => {
  read.mockReset().mockImplementation(async (_tx, _index, count) => {
    if (count === 'stake') throw new Error('503');
    return tally;
  });
  show();
  expect(await screen.findByRole('cell', { name: '66.7% 2' })).toBeVisible();
  expect(screen.getByText(/Stake weighting is not available/)).toBeVisible();
  openCounting();
  expect(
    screen.getByRole('radio', { name: 'One per credential' }),
  ).toBeChecked();
  expect(
    screen.queryByText('Survey results are unavailable'),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'By stake' }));
  expect(
    await screen.findByText('Survey results are unavailable'),
  ).toBeVisible();
});

test('keeps results on screen when stake loads once and a later refresh fails', async () => {
  read.mockReset().mockResolvedValue(tally);
  const client = show();
  expect(await screen.findByRole('radio', { name: 'By stake' })).toBeChecked();
  read.mockImplementation(async (_tx, _index, count) => {
    if (count === 'stake') throw new Error('503');
    return tally;
  });
  await act(() => client.invalidateQueries({ queryKey: ['survey-tally'] }));
  expect(
    await screen.findByText(/Stake weighting is not available/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('radio', { name: 'One per credential' }),
  ).toBeChecked();
  expect(screen.getByRole('cell', { name: '66.7% 2' })).toBeVisible();
});

test('lists the options of a question nobody has answered', async () => {
  read.mockReset().mockResolvedValue(tally);
  show({
    questions: [
      survey.questions[0],
      { question_index: 1, prompt: 'And then?', options: ['North'] },
    ],
  });
  expect(await screen.findByText('Options as asked: 1')).toBeVisible();
  expect(screen.queryByText('Options as asked: 0')).not.toBeInTheDocument();
});

test('starts with one per credential when no role that may answer can be weighed', async () => {
  read.mockReset().mockResolvedValue(tally);
  show({ eligible_roles: [2, 4] });
  expect(
    await screen.findByRole('radio', { name: 'One per credential' }),
  ).toBeChecked();
  expect(read).toHaveBeenCalledExactlyOnceWith(
    tx,
    0,
    'credential',
    expect.any(AbortSignal),
  );
});

test('folds a long survey to one finding per role, and opens every question at once', async () => {
  const questions = [0, 1, 2, 3, 4].map((question_index) => ({
    ...survey.questions[0],
    question_index,
    prompt: `Prompt ${question_index}`,
  }));
  read.mockReset().mockResolvedValue({
    ...tally,
    data: {
      ...tally.data,
      roles: tally.data.roles.map((row) => ({
        ...row,
        questions: questions.map(({ question_index }) => ({
          ...row.questions[0],
          question_index,
        })),
      })),
    },
  });
  show({ questions });
  const card = (name: string) => screen.getByRole('button', { name });
  await screen.findByRole('button', { name: '1. Prompt 0' });
  expect(card('1. Prompt 0')).toHaveAttribute('aria-expanded', 'true');
  expect(card('2. Prompt 1')).toHaveAttribute('aria-expanded', 'false');
  // By stake is chosen but these answers carry no weights, so the line says so.
  expect(
    screen.getAllByText('DReps: East leads with 66.7% · One per credential'),
  ).toHaveLength(4);
  expect(
    screen.getAllByText(
      'Stakeholders: East leads with 100% · One per credential',
    ),
  ).toHaveLength(4);
  fireEvent.click(screen.getByRole('radio', { name: 'One per credential' }));
  expect(
    await screen.findAllByText('DReps: East leads with 66.7%'),
  ).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Open all questions' }));
  for (let n = 0; n < 5; n++)
    expect(card(`${n + 1}. Prompt ${n}`)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  expect(screen.queryByText(/leads with/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close all questions' }));
  expect(card('1. Prompt 0')).toHaveAttribute('aria-expanded', 'false');
});

test('a folded multi-select question says when most people chose none', async () => {
  const drep = tally.data.roles[0];
  read.mockReset().mockResolvedValue({
    ...tally,
    data: {
      ...tally.data,
      roles: [
        {
          ...drep,
          questions: [
            {
              ...drep.questions[0],
              type_tag: 2,
              figures: { option_counts: { 0: 1, 1: 0 }, none_selected: 2 },
            },
          ],
        },
      ],
    },
  });
  show({
    eligible_roles: [0],
    questions: [
      survey.questions[0],
      { question_index: 1, prompt: 'And then?', options: ['North'] },
    ],
  });
  fireEvent.click(
    await screen.findByRole('button', { name: '1. Where next?' }),
  );
  expect(
    screen.getByText(/DReps: None of these leads with 66.7%/),
  ).toBeVisible();
});

test('does not say nobody answered when everyone skipped the question', async () => {
  read.mockReset().mockResolvedValue({
    ...tally,
    data: {
      ...tally.data,
      roles: [
        {
          ...tally.data.roles[0],
          questions: [
            {
              ...tally.data.roles[0].questions[0],
              answered: 0,
              abstain: 3,
              figures: { option_counts: {} },
            },
          ],
        },
      ],
    },
  });
  show();
  expect(await screen.findByText(/3 abstained/)).toBeVisible();
  expect(screen.queryByText('No answers counted yet')).not.toBeInTheDocument();
});

test('puts role headings directly under the only question', async () => {
  read.mockReset().mockResolvedValue(tally);
  show({
    questions: [
      {
        ...survey.questions[0],
        options: ['A much longer option than a column can hold', 'West'],
      },
    ],
  });
  expect(
    await screen.findByRole('heading', { name: 'DReps', level: 3 }),
  ).toBeVisible();
});
