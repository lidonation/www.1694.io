import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test } from 'vitest';
import german from '../../../../messages/de.json';
import messages from '../../../../messages/en.json';
import { ratingRatio } from '@/components/surveys/surveyResultFigures';
import { SurveyQuestionResult } from '@/components/surveys/SurveyQuestionResult';
import { chartViewSetting } from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';

beforeEach(() => settings.reset(chartViewSetting));

// Concrete gateway field names with the counts from Spec 26's seven type vectors.
const cases = [
  { tag: 0, answered: 2, figures: {}, text: '2 answered' },
  {
    tag: 1,
    answered: 3,
    figures: { option_counts: { 1: 2, 2: 1 } },
    text: '2 · 66.7%',
  },
  {
    tag: 2,
    answered: 2,
    figures: { option_counts: { 0: 1, 2: 1 }, none_selected: 1 },
    text: 'None of these',
  },
  {
    tag: 3,
    answered: 3,
    figures: {
      first_preferences: { 0: 1, 1: 1, 3: 1 },
      ranked_by: { 0: 2, 1: 2, 2: 1, 3: 1 },
      pairwise: { 0: { 1: 1 } },
    },
    text: '1 · 33.3% · 2 ranked this',
  },
  {
    tag: 4,
    answered: 3,
    figures: {
      count: 3,
      median: '10',
      q1: '-45',
      q3: '25',
      lowest: -45,
      highest: 25,
      histogram: [{ lowest: -45, highest: -42, count: 1 }],
    },
    text: 'Median 10 · Middle half -45 to 25 · Lowest -45 · Highest 25',
  },
  {
    tag: 5,
    answered: 2,
    figures: {
      points_total: { 0: 50, 1: 30, 2: 100, 3: 20 },
      givers: { 0: 1, 1: 1, 2: 2, 3: 1 },
    },
    text: '100 points · 50% of all points · 2 gave points',
  },
  {
    tag: 6,
    answered: 2,
    figures: {
      options: {
        0: { count: 2, distribution: { 4: 1, 5: 1 }, summary: { mean: 4.5 } },
      },
    },
    text: '2 rated this · Average 4.5',
  },
];

test.each(cases)(
  'renders vector figures for question tag $tag',
  ({ tag, answered, figures, text }) => {
    render(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <SurveyQuestionResult
          question={{
            question_index: 0,
            type_tag: tag,
            answered,
            abstain: 0,
            figures,
          }}
          definition={{ question_index: 0, options: ['A', 'B', 'C', 'D'] }}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByText(new RegExp(text))).not.toHaveLength(0);
    if (tag === 3) {
      fireEvent.click(
        screen.getByRole('button', { name: 'Show head-to-head' }),
      );
      expect(screen.getByText('A ranked above B')).toBeInTheDocument();
      expect(screen.getAllByText('2 of 3').length).toBeGreaterThan(0);
    }
    if (tag >= 1) {
      const chart = screen.getAllByRole('button', { name: 'Show as table' })[0];
      const controlledId = chart.getAttribute('aria-controls')!;
      const chartRoot = document.getElementById(controlledId)!;
      const values = Array.from(chartRoot.querySelectorAll('li')).map(
        (row) =>
          row.lastElementChild?.previousElementSibling?.lastElementChild
            ?.textContent,
      );
      expect(values.length).toBeGreaterThan(0);
      fireEvent.click(chart);
      for (const value of values) expect(chartRoot).toHaveTextContent(value!);
    }
  },
);

test('by stake, rating bars follow the weighted average and the count stays beside it', () => {
  const average = (option: number, numerator: string) => ({
    option,
    average: { numerator, denominator: '100' },
  });
  const rated = (mean: number) => ({
    count: 2,
    distribution: {},
    summary: { mean },
  });
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <SurveyQuestionResult
        question={{
          question_index: 0,
          type_tag: 6,
          answered: 2,
          abstain: 0,
          figures: { options: { 0: rated(100), 1: rated(50) } },
        }}
        definition={{ question_index: 0, options: ['A', 'B'] }}
        weighting={{
          measure: 'stake',
          epoch: 1,
          live: true,
          source: 'drep_voting_power',
          averages: [average(0, '2500'), average(1, '10000')],
        }}
      />
    </NextIntlClientProvider>,
  );
  const [a, b] = screen.getAllByRole('listitem');
  expect(a).toHaveTextContent(
    'Weighted average 25 · 2 rated this · Average 100',
  );
  expect(a.querySelector('rect')).toHaveAttribute('width', '25');
  expect(b.querySelector('rect')).toHaveAttribute('width', '100');
});

test.each([
  [{ kind: 'numeric', min: 0, max: 10 }, 2, 0.2],
  [{ kind: 'numeric', min: -5, max: 5 }, -2.5, 0.25],
  [{ kind: 'count', count: 5 }, 0, 0.2],
  [{ kind: 'labels', labels: ['Low', 'High'] }, 1, 1],
  [undefined, 2, 0.5],
])('draws a rating against its scale: %j', (scale, value, ratio) => {
  expect(
    ratingRatio({ question_index: 0, spec: { scale } }, value, 4),
  ).toBeCloseTo(ratio);
});

test('writes a half-step median the way the page language does', () => {
  render(
    <NextIntlClientProvider locale="de" messages={german} timeZone="UTC">
      <SurveyQuestionResult
        question={{
          question_index: 0,
          type_tag: 4,
          answered: 2,
          abstain: 0,
          figures: {
            count: 2,
            median: '1000.5',
            q1: '1000',
            q3: '1001',
            lowest: 1000,
            highest: 1001,
            histogram: [{ lowest: 1000, highest: 1001, count: 2 }],
          },
        }}
        definition={{ question_index: 0 }}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText(/1\.000,5/)).toBeVisible();
});
