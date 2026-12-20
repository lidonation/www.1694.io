import { act, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { SurveyAnswerForm } from '@/components/surveys/SurveyAnswerForm';
import { surveyDetail } from '@/services/requests/surveyDetail';
import * as progress from '@/services/requests/surveyAnswerProgress';
import messages from '../../../../messages/en.json';

vi.mock('@/services/requests/surveyAnswerProgress', async (original) => {
  const actual = await original<typeof progress>();
  const read = vi.fn();
  const write = vi.fn();
  const clear = vi.fn();
  return {
    ...actual,
    readSurveyProgress: read,
    writeSurveyProgress: write,
    clearSurveyProgress: clear,
    // Account saves go through the mocked requests; page and browser stores stay real.
    surveyProgressStore: (
      ...args: Parameters<typeof actual.surveyProgressStore>
    ) => {
      const store = actual.surveyProgressStore(...args);
      return store.where !== 'account'
        ? store
        : {
            where: store.where,
            read: (signal?: AbortSignal) => read(args[0], args[1], signal),
            write: (value: unknown) => write(args[0], args[1], value),
            clear: () => clear(args[0], args[1]),
          };
    },
  };
});
const read = vi.mocked(progress.readSurveyProgress);
const write = vi.mocked(progress.writeSurveyProgress);
const clear = vi.mocked(progress.clearSurveyProgress);
beforeEach(() => {
  vi.useRealTimers();
  read.mockReset().mockResolvedValue(null);
  write.mockReset().mockResolvedValue(undefined);
  clear.mockReset().mockResolvedValue(undefined);
});

const identity = { role: 'stakeholder', credential: 'stake1' } as const;
const choice = (question_index: number, prompt: string) => ({
  question_index,
  type_tag: 1,
  required: true,
  spec: {},
  prompt,
  option_count: 3,
  options: ['Alpha', 'Beta', 'Gamma'],
});
const survey = surveyDetail.parse({
  tx_hash: 'a'.repeat(64),
  survey_index: 2,
  spec_version: 5,
  valid: true,
  eligible_roles: [3],
  end_epoch: 614,
  closes_at: null,
  cancellation: null,
  submission_mode: 0,
  content_anchor: null,
  linked_actions: [],
  owner: null,
  source: 'cip179',
  questions: [choice(0, 'First'), choice(1, 'Second')],
});
const show = (
  who: typeof identity | { role: 'keyholder'; credential: string } = identity,
) =>
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SurveyAnswerForm
        survey={survey}
        presentation={{ status: 'unavailable' }}
        identity={who}
        onReview={vi.fn()}
      />
    </NextIntlClientProvider>,
  );

test('saved answers, position and rationale come back for the same identity', async () => {
  read.mockResolvedValue({
    drafts: { '0': { choices: [1] }, '1': { choices: [7] } },
    position: 1,
    rationale: 'Earlier note',
  });
  show();
  expect(
    await screen.findByText('We restored the answers you saved earlier.'),
  ).toBeVisible();
  expect(read).toHaveBeenCalledWith(survey, identity, expect.anything());
  expect(screen.getByRole('heading', { name: '2. Second' })).toBeVisible();
  // An option the survey does not have is dropped, not restored.
  expect(screen.getByRole('radio', { name: 'Alpha' })).not.toBeChecked();
  expect(screen.getByRole('textbox', { name: 'Rationale' })).toHaveValue(
    'Earlier note',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
  expect(screen.getByRole('radio', { name: 'Beta' })).toBeChecked();
});

test('answering saves progress after a pause, and starting over clears it', async () => {
  show();
  await screen.findByText(
    'Your answers save as you go, so you can finish later on any device.',
  );
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole('radio', { name: 'Gamma' }));
  expect(write).not.toHaveBeenCalled();
  await act(async () => {
    vi.advanceTimersByTime(5000);
  });
  expect(write).toHaveBeenCalledWith(
    survey,
    identity,
    expect.objectContaining({ drafts: { '0': { choices: [2] } } }),
  );
  vi.useRealTimers();
  expect(await screen.findByText('Progress saved.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
  expect(clear).toHaveBeenCalledWith(survey, identity);
  expect(screen.getByRole('heading', { name: '1. First' })).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Gamma' })).not.toBeChecked();
});

test('keyholders without a Voting Center session keep progress in the page only', async () => {
  show({ role: 'keyholder', credential: 'addr1' });
  fireEvent.click(screen.getByRole('radio', { name: 'Gamma' }));
  await new Promise((resolve) => setTimeout(resolve, 1000));
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  expect(screen.queryByText('Progress saved.')).toBeNull();
});

test('sealed surveys save in this browser only, never on the server', async () => {
  window.localStorage.clear();
  const sealed = { ...survey, submission_mode: 1 };
  const view = () =>
    render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <SurveyAnswerForm
          survey={sealed}
          presentation={{ status: 'unavailable' }}
          identity={identity}
          onReview={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
  const first = view();
  await screen.findByText(
    'Your answers save in this browser as you go, so you can finish later here.',
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Gamma' }));
  expect(
    await screen.findByText('Progress saved.', {}, { timeout: 3000 }),
  ).toBeVisible();
  first.unmount();
  view();
  expect(
    await screen.findByText('We restored the answers you saved earlier.'),
  ).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Gamma' })).toBeChecked();
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
  await vi.waitFor(() =>
    expect(
      Object.keys(window.localStorage).filter((key) =>
        key.startsWith('1694:survey-progress:'),
      ),
    ).toEqual([]),
  );
});

test('a click or key press while progress loads does not discard it', async () => {
  let resolve: (value: unknown) => void = () => undefined;
  read.mockReturnValue(new Promise((done) => (resolve = done)) as never);
  show();
  const form = screen.getByRole('heading', { name: '1. First' });
  fireEvent.pointerDown(form);
  fireEvent.keyDown(form, { key: 'Tab' });
  await act(async () => {
    resolve({
      drafts: { '0': { choices: [1] } },
      position: 0,
      rationale: null,
    });
  });
  expect(
    await screen.findByText('We restored the answers you saved earlier.'),
  ).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Beta' })).toBeChecked();
  await new Promise((done) => setTimeout(done, 1000));
  expect(write).not.toHaveBeenCalled();
});

test('leaving the form inside the save delay still saves the last edit', async () => {
  const view = show();
  await screen.findByText(
    'Your answers save as you go, so you can finish later on any device.',
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Gamma' }));
  expect(write).not.toHaveBeenCalled();
  view.unmount();
  expect(write).toHaveBeenCalledWith(
    survey,
    identity,
    expect.objectContaining({ drafts: { '0': { choices: [2] } } }),
  );
});
