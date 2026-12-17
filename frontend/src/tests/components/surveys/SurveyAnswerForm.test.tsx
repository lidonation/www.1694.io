import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { SurveyAnswerForm } from '@/components/surveys/SurveyAnswerForm';
import {
  surveyDetail,
  type SurveyQuestion,
} from '@/services/requests/surveyDetail';
import messages from '../../../../messages/en.json';

const identity = { role: 'stakeholder', credential: 'fixture-key' } as const;
const question = (
  type_tag: number,
  spec: SurveyQuestion['spec'] = {},
  required = false,
): SurveyQuestion => ({
  question_index: 0,
  type_tag,
  required,
  spec,
  prompt: 'Question prompt',
  option_count: [0, 4].includes(type_tag) ? null : 3,
  options: ['Alpha', 'Beta', 'Gamma'],
});
function show(questions: SurveyQuestion[], sealed = false) {
  const survey = surveyDetail.parse({
    tx_hash: 'a'.repeat(64),
    survey_index: 0,
    spec_version: 5,
    valid: true,
    eligible_roles: [3],
    end_epoch: 614,
    closes_at: null,
    cancellation: null,
    submission_mode: sealed ? 1 : 0,
    content_anchor: null,
    linked_actions: [],
    owner: null,
    source: 'cip179',
    questions,
  });
  const onReview = vi.fn();
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SurveyAnswerForm
        survey={survey}
        presentation={{ status: 'unavailable' }}
        identity={identity}
        onReview={onReview}
      />
    </NextIntlClientProvider>,
  );
  return {
    onReview,
    review: () =>
      fireEvent.click(screen.getByRole('button', { name: 'Review' })),
  };
}

test('multi-select enforces both bounds and distinguishes None from skipping all questions', async () => {
  const { onReview, review } = show([
    question(2, { minSelections: 0, maxSelections: 1 }),
    {
      ...question(2, { minSelections: 2, maxSelections: 3 }),
      question_index: 1,
      prompt: 'Second',
    },
  ]);
  await fireEvent.click(
    screen.getByRole('button', { name: 'Show all questions' }),
  );
  const limited = within(
    screen.getByRole('group', { name: '1. Question prompt' }),
  );
  const minimum = within(screen.getByRole('group', { name: '2. Second' }));
  await fireEvent.click(limited.getByRole('checkbox', { name: 'Alpha' }));
  await fireEvent.click(limited.getByRole('checkbox', { name: 'Beta' }));
  expect(limited.getByText('Choose at most 1.')).toBeVisible();
  await fireEvent.click(minimum.getByRole('checkbox', { name: 'Alpha' }));
  expect(minimum.getByText('Choose at least 2.')).toBeVisible();
  await fireEvent.click(
    limited.getByRole('checkbox', { name: 'Skip this question' }),
  );
  await fireEvent.click(
    minimum.getByRole('checkbox', { name: 'Skip this question' }),
  );
  await review();
  expect(
    screen.getByText(/Not answering at all is not an abstain/),
  ).toBeVisible();
  expect(onReview).not.toHaveBeenCalled();
  await fireEvent.click(
    limited.getByRole('checkbox', { name: 'Skip this question' }),
  );
  await fireEvent.click(
    limited.getByRole('checkbox', { name: 'None of these' }),
  );
  await review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [[2, 0, []]],
    skipped: [1],
  });
});

test('guided ranking advances only at its limit and preserves preference order through review', async () => {
  const { review, onReview } = show([
    question(3, { minRanked: 1, maxRanked: 2 }, true),
    { ...question(1, {}, true), question_index: 1, prompt: 'Second' },
  ]);
  const click = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));
  await click('Next');
  expect(screen.getByText('Answer this required question.')).toBeVisible();
  await click('Add Beta');
  await click('Add Alpha');
  await screen.findByRole('group', { name: '2. Second' }, { timeout: 3000 });
  await click('Previous');
  expect(screen.getByRole('button', { name: 'Remove Beta' })).toBeVisible();
  await click('Next');
  await fireEvent.click(screen.getByRole('radio', { name: 'Gamma' }));
  await review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [
      [3, 0, [1, 0]],
      [1, 1, 2],
    ],
    skipped: [],
  });
});

test('drag preview tracks the pointer, cancels and drops into the displayed slot', () => {
  const { onReview, review } = show([
    question(3, { minRanked: 1, maxRanked: 3 }, true),
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Add Alpha' }));
  const handle = screen
    .getByRole('button', { name: 'Add Beta' })
    .closest('li')!
    .querySelector('span')!;
  handle.setPointerCapture = vi.fn();
  const drag = () => {
    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 10,
      clientY: 100,
    });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 50, clientY: 0 });
  };
  drag();
  expect(document.querySelector('[data-rank-preview]')).toHaveTextContent(
    'Beta',
  );
  expect(document.querySelector('[data-rank-slot]')).toHaveTextContent('#1');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(document.querySelector('[data-rank-preview]')).toBeNull();
  drag();
  fireEvent.pointerUp(handle, { pointerId: 1 });
  review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [[3, 0, [1, 0]]],
    skipped: [],
  });
});

test('ranking retains focus on moved items, and checks both bounds', async () => {
  const { review, onReview } = show([
    question(3, { minRanked: 2, maxRanked: 2 }, true),
  ]);
  async function press(name: string) {
    const button = screen.getByRole('button', { name });
    button.focus();
    fireEvent.click(button);
  }
  await press('Add Alpha');
  expect(screen.getByRole('button', { name: 'Remove Alpha' })).toHaveFocus();
  expect(screen.getByText('Rank at least 2.')).toBeVisible();
  await press('Add Beta');
  await press('Move up Beta');
  expect(screen.getByRole('button', { name: 'Remove Beta' })).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('Beta is ranked 1.');
  await press('Move down Beta');
  await press('Add Gamma');
  expect(screen.getByText('Rank at most 2.')).toBeVisible();
  await press('Remove Alpha');
  expect(screen.getByRole('button', { name: 'Add Alpha' })).toHaveFocus();
  await review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [[3, 0, [1, 2]]],
    skipped: [],
  });
});

test('shows only the valid neighbor at an uneven upper bound', () => {
  show([question(4, { min: 0, max: 10, step: 4 }, true)]);
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '9' } });
  expect(screen.getByText('Enter a number from 0 to 8.')).toBeVisible();
});

test('numeric range gives bounds and neighboring steps; buttons step from the grid', async () => {
  const { review, onReview } = show([
    question(4, { min: -5, max: 10, step: 5 }, true),
  ]);
  const field = screen.getByRole('spinbutton');
  fireEvent.change(field, { target: { value: '11' } });
  expect(screen.getByText('Enter a number from -5 to 10.')).toBeVisible();
  fireEvent.change(field, { target: { value: '1' } });
  expect(screen.getByText('Use a step of 5: 0 or 5.')).toBeVisible();
  await fireEvent.click(screen.getByRole('button', { name: /^Increase:/ }));
  expect(field).toHaveValue(5);
  await fireEvent.click(screen.getByRole('button', { name: /^Decrease:/ }));
  expect(field).toHaveValue(0);
  await review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [[4, 0, '0']],
    skipped: [],
  });
});

test('points are in option order, announce allocation, and block both sides of the budget', async () => {
  const { onReview, review } = show([question(5, { budget: 100 }, true)]);
  const fields = screen.getAllByRole('spinbutton');
  expect(fields[0]).toHaveAccessibleName('Alpha');
  expect(fields[1]).toHaveAccessibleName('Beta');
  expect(fields[2]).toHaveAccessibleName('Gamma');
  fireEvent.change(fields[0]!, { target: { value: '80' } });
  expect(screen.getByText('Allocated 80 of 100 · 20 left')).toHaveAttribute(
    'aria-live',
    'polite',
  );
  await review();
  fireEvent.change(fields[1]!, { target: { value: '21' } });
  expect(
    screen.getByText('Allocate exactly 100 points. You have 1 too many.'),
  ).toBeVisible();
  await review();
  expect(onReview).not.toHaveBeenCalled();
  fireEvent.change(fields[1]!, { target: { value: '20' } });
  await review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [
      [
        5,
        0,
        [
          [0, '80'],
          [1, '20'],
        ],
      ],
    ],
    skipped: [],
  });
});

test('rating preserves label text and requires every option; sealed surveys hide rationale', async () => {
  const { onReview, review } = show(
    [
      question(
        6,
        {
          scale: { kind: 'labels', labels: ['Poor', 'Good'] },
          requireAll: true,
        },
        true,
      ),
    ],
    true,
  );
  expect(screen.queryByText('Add a rationale')).not.toBeInTheDocument();
  expect(screen.queryByText('Skip this question')).not.toBeInTheDocument();
  await fireEvent.click(
    within(screen.getByRole('radiogroup', { name: 'Alpha' })).getByRole(
      'radio',
      { name: 'Poor' },
    ),
  );
  expect(screen.getByText('Rate every option (2 left).')).toBeVisible();
  await review();
  expect(onReview).not.toHaveBeenCalled();
  for (const name of ['Beta', 'Gamma'])
    await fireEvent.click(
      within(screen.getByRole('radiogroup', { name })).getByRole('radio', {
        name: 'Good',
      }),
    );
  await review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [
      [
        6,
        0,
        [
          [0, '0'],
          [1, '1'],
          [2, '1'],
        ],
      ],
    ],
    skipped: [],
  });
});

test('optional custom is automatically skipped with its method; rationale carries a public disclosure and limit', async () => {
  const custom = question(0, {
    method: { url: 'https://example.test/method' },
  });
  const { onReview, review } = show([
    custom,
    { ...question(1, {}, true), question_index: 1 },
  ]);
  expect(
    screen.getByRole('link', { name: 'https://example.test/method' }),
  ).toHaveAttribute('href', 'https://example.test/method');
  expect(screen.getByText(/skipped and counted as an abstain/)).toBeVisible();
  await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await fireEvent.click(screen.getByRole('radio', { name: 'Alpha' }));
  await fireEvent.click(
    screen.getByRole('checkbox', { name: 'Add a rationale' }),
  );
  const rationale = screen.getByRole('textbox', { name: 'Rationale' });
  expect(rationale).toHaveAccessibleDescription(/will be public/);
  expect(rationale).toHaveAttribute('maxlength', '5000');
  fireEvent.input(rationale, { target: { value: 'x'.repeat(5001) } });
  await review();
  expect(onReview).not.toHaveBeenCalled();
  fireEvent.input(rationale, { target: { value: 'x'.repeat(5000) } });
  expect(screen.getByText('5000 of 5000 characters')).toBeVisible();
  await review();
  expect(onReview).toHaveBeenCalledWith({
    identity,
    answers: [[1, 1, 0]],
    skipped: [0],
    rationale: 'x'.repeat(5000),
  });
});

function waitPastAutoAdvance() {
  act(() => {
    vi.advanceTimersByTime(2000);
  });
}

test('guided auto-advance follows pointer selections but never keyboard selections', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    show([
      question(1, {}, true),
      { ...question(1, {}, true), question_index: 1, prompt: 'Second' },
    ]);
    const alpha = screen.getByRole('radio', { name: 'Alpha' });
    fireEvent.keyDown(alpha, { key: ' ' });
    fireEvent.click(alpha);
    waitPastAutoAdvance();
    expect(
      screen.getByRole('group', { name: '1. Question prompt' }),
    ).toBeVisible();
    const beta = screen.getByRole('radio', { name: 'Beta' });
    fireEvent.pointerDown(beta);
    fireEvent.click(beta);
    waitPastAutoAdvance();
    expect(screen.getByRole('group', { name: '2. Second' })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test('a completed rating group advances once, not again when a rating is edited', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    show([
      question(6, {
        scale: { kind: 'labels', labels: ['Poor', 'Good'] },
        requireAll: true,
      }),
      { ...question(1, {}, true), question_index: 1, prompt: 'Second' },
    ]);
    const rate = (name: string, label: string) => {
      const radio = within(screen.getByRole('radiogroup', { name })).getByRole(
        'radio',
        { name: label },
      );
      fireEvent.pointerDown(radio);
      fireEvent.click(radio);
    };
    for (const name of ['Alpha', 'Beta', 'Gamma']) rate(name, 'Good');
    waitPastAutoAdvance();
    expect(screen.getByRole('group', { name: '2. Second' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    rate('Beta', 'Poor');
    waitPastAutoAdvance();
    expect(
      screen.getByRole('group', { name: '1. Question prompt' }),
    ).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test('allocation slider pins an over-budget entry to the end of its track', () => {
  show([question(5, { budget: 100 }, true)]);
  fireEvent.change(screen.getAllByRole('spinbutton')[0]!, {
    target: { value: '150' },
  });
  expect(screen.getByRole('slider', { name: 'Alpha' })).toHaveAttribute(
    'aria-valuetext',
    '100',
  );
});
