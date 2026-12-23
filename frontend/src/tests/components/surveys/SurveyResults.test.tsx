import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import messages from '../../../../messages/en.json';
import { SurveyResults } from '@/components/surveys/SurveyResults';
import { settings } from '@/lib/settings/service';
import { chartViewSetting } from '@/lib/settings/definitions';
import { getSurveyTally } from '@/services/requests/getSurveyTally';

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

test('one tally read supplies separate role figures, abstains and a matching chart/table view', async () => {
  read.mockReset().mockResolvedValue(tally);
  show();
  const all = await screen.findByRole('tabpanel', { name: 'All roles' });
  expect(read).toHaveBeenCalledTimes(1);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show answer rate and spread' }),
  );
  expect(within(all).getByText('80%')).toBeVisible();
  expect(within(all).getByText('East 66.7%')).toBeVisible();
  const drep = within(all).getByRole('region', { name: 'DReps' });
  const stakeholder = within(all).getByRole('region', { name: 'Stakeholders' });
  expect(within(drep).getByText(/2 · 66.7%/)).toBeInTheDocument();
  expect(within(stakeholder).getByText(/1 abstained/)).toBeInTheDocument();
  fireEvent.click(within(drep).getByRole('button', { name: 'Show as table' }));
  expect(within(drep).getByText(/2 · 66.7%/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Stakeholders 2' }));
  expect(within(screen.getByRole('tabpanel')).getByText('50%')).toBeVisible();
  expect(
    within(screen.getByRole('tabpanel')).queryByRole('region', {
      name: 'DReps',
    }),
  ).not.toBeInTheDocument();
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
  const panel = await screen.findByRole('tabpanel', { name: 'All roles' });
  expect(within(panel).getByText(new RegExp(copy))).toBeInTheDocument();
  if (phase === 'final')
    expect(
      within(panel).getByText(/1 answer excluded at the close/),
    ).toBeInTheDocument();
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

test('shows an empty state for a role without counted answers', async () => {
  read.mockReset().mockResolvedValue({
    ...tally,
    data: {
      ...tally.data,
      roles: [
        ...tally.data.roles,
        { role: 2, answered: 0, sealed_answers_received: 0, questions: [] },
      ],
    },
  });
  show({ eligible_roles: [0, 3, 2] });
  fireEvent.click(
    await screen.findByRole('tab', { name: 'Committee members 0' }),
  );
  const panel = within(screen.getByRole('tabpanel'));
  expect(panel.getByText('No answers counted yet')).toBeVisible();
  expect(panel.queryByText(/5 answers counted/)).not.toBeInTheDocument();
});

test('distinguishes loading, absent answers and gateway failure', async () => {
  read.mockReset().mockResolvedValue({
    ...tally,
    data: {
      ...tally.data,
      answers_counted: 0,
      answers_received: 0,
      roles: [],
    },
  });
  show();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading survey results',
  );
  expect(
    within(await screen.findByRole('tabpanel')).getByText(
      'No answers counted yet',
    ),
  ).toBeInTheDocument();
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
  const tallyLink = { name: /Download tally CSV/i };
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
  const all = screen.getByRole('tabpanel', { name: 'All roles' });
  expect(within(all).getAllByText(/By stake at epoch 99/)).toHaveLength(1);
  const drepPanel = within(all).getByRole('region', { name: 'DReps' });
  const stakeholderPanel = within(all).getByRole('region', {
    name: 'Stakeholders',
  });
  const width = () =>
    Number(drepPanel.querySelector('svg rect')!.getAttribute('width'));
  expect(
    within(drepPanel).getByText('Weighted share: 90% · 2 of 3 answers (66.7%)'),
  ).toBeInTheDocument();
  expect(width()).toBeCloseTo(90, 0);
  expect(
    within(stakeholderPanel).queryByText(/Weighted share/),
  ).not.toBeInTheDocument();
  expect(
    within(stakeholderPanel).getByText(
      'Weighting is not available for these answers.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '1. Where next?' }));
  expect(screen.getByText('DReps: East leads with 90%')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '1. Where next?' }));

  fireEvent.click(screen.getByRole('radio', { name: 'One per credential' }));
  expect(await screen.findByText('2 · 66.7%')).toBeInTheDocument();
  expect(screen.queryByText(/By stake at epoch/)).not.toBeInTheDocument();
  expect(screen.getByRole('link', tallyLink)).toHaveAttribute(
    'href',
    expect.stringMatching(/\/tally\.csv$/),
  );
});

test('shows the plain count when stake cannot be read, and the failure only when asked for', async () => {
  read.mockReset().mockImplementation(async (_tx, _index, count) => {
    if (count === 'stake') throw new Error('503');
    return tally;
  });
  show();
  expect(
    await screen.findByText(/Stake weighting is not available/),
  ).toBeVisible();
  expect(screen.getByText('2 · 66.7%')).toBeInTheDocument();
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
  ).toBeVisible();
  expect(
    screen.getByRole('radio', { name: 'One per credential' }),
  ).toBeChecked();
  expect(screen.getByText('2 · 66.7%')).toBeInTheDocument();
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
  show({ eligible_roles: [0] });
  fireEvent.click(
    await screen.findByRole('button', { name: '1. Where next?' }),
  );
  expect(
    screen.getByText(/DReps: None of these leads with 66.7%/),
  ).toBeVisible();
});
