import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { expect, test } from 'vitest';
import { screen, within } from '@testing-library/react';
import { PulseFigures } from '@/components/pulse/PulseFigures';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
const figures = {
  epoch: 594,
  sourceUpdatedAt: '2026-12-01T10:00:00Z',
  votes: { total: 12, yes: 8, no: 2, abstain: 2 },
  delegations: { count: 20, dreps: 7, lovelace: '4000003047640000' },
  notes: { count: 4, dreps: 4 },
};
test('labels the whole-epoch section, reuses hidden bars with readable choices/counts and exact ADA formatting', async () => {
  const { container } = renderUi(
    <main>
      <PulseFigures figures={figures} error={false} stale={false} />
    </main>,
  );
  const section = screen.getByRole('region', { name: 'Epoch 594 so far' });
  expect(
    within(section)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(['Votes', 'Delegations', 'Notes']);
  for (const word of [
    'Yes',
    'No',
    'Abstained',
    'to 7 DReps',
    'by 4 DReps',
    'All activity. Filters do not change these figures.',
  ])
    expect(within(section).getByText(word)).toBeVisible();
  expect(section.querySelectorAll('[aria-hidden="true"]')).toHaveLength(4);
  expect(
    within(section).getByRole('img', { name: /4,000,003,047.64/ }),
  ).toBeVisible();
  expect(section.closest('[aria-live]')).toBeNull();
  await expectNoAxeViolations(container);
});
test('keeps the same cards for loading, failure, stale and a new epoch without live regions', () => {
  const { rerender } = renderUi(<PulseFigures error={false} stale={false} />);
  expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);
  rerenderWith({ error: true });
  expect(screen.getByText('Could not load the figures.')).toBeVisible();
  rerenderWith({ figures, error: false, stale: true });
  expect(screen.getByText('As of')).toBeVisible();
  expect(screen.queryByText(/Epoch unavailable/)).toBeNull();
  expect(screen.getAllByRole('time').length).toBeGreaterThan(0);
  rerenderWith({
    figures: {
      ...figures,
      epoch: 595,
      votes: { total: 0, yes: 0, no: 0, abstain: 0 },
    },
    error: false,
    stale: false,
  });
  expect(
    screen.getByRole('region', { name: 'Epoch 595 so far' }),
  ).toBeVisible();
  function rerenderWith(props: object) {
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PulseFigures error={false} stale={false} {...props} />
      </NextIntlClientProvider>,
    );
  }
});
test('shows the vote total without drawing unknown choices as zero', () => {
  renderUi(
    <PulseFigures
      figures={{
        ...figures,
        votes: { total: 15, yes: null, no: null, abstain: null },
      }}
      error={false}
      stale={false}
    />,
  );
  const section = screen.getByRole('region', { name: 'Epoch 594 so far' });
  expect(within(section).getByText('15')).toBeVisible();
  for (const word of ['Yes', 'No', 'Abstained'])
    expect(within(section).queryByText(word)).toBeNull();
});
test('groups large whole-epoch counts with the locale formatter', () => {
  renderUi(
    <PulseFigures
      figures={{
        ...figures,
        votes: { total: 12345, yes: 12000, no: 300, abstain: 45 },
        delegations: { ...figures.delegations, count: 2048, dreps: 1500 },
        notes: { count: 1001, dreps: 3 },
      }}
      error={false}
      stale={false}
    />,
  );
  for (const text of ['12,345', '12,000', '2,048', '1,001', 'to 1,500 DReps'])
    expect(screen.getByText(text)).toBeInTheDocument();
});

test('shows the delegation count alone while the gateway serves no DReps or stake', () => {
  renderUi(
    <main>
      <PulseFigures
        figures={{
          ...figures,
          delegations: { count: 20, dreps: null, lovelace: null },
        }}
        error={false}
        stale={false}
      />
    </main>,
  );
  const section = screen.getByRole('region', { name: 'Epoch 594 so far' });
  expect(within(section).getByText('20')).toBeVisible();
  expect(within(section).queryByText(/Newly delegated/i)).toBeNull();
  expect(within(section).queryByText(/to \d+ DReps?/i)).toBeNull();
});
