import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';
import { NotFoundGoals } from '@/components/system/NotFoundGoals';

const { actions, surveys, dreps } = vi.hoisted(() => ({
  actions: vi.fn(),
  surveys: vi.fn(),
  dreps: vi.fn(),
}));
vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActions: actions,
}));
vi.mock('@/services/requests/surveys', () => ({ getSurveys: surveys }));
vi.mock('@/hooks/useGetDRepsQuery', () => ({ useGetDRepsQuery: dreps }));
vi.mock('@/components/ui/Link', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/components/search/GlobalSearch', () => ({
  GlobalSearch: () => null,
}));

function show() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={new QueryClient()}>
        <NotFoundGoals />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

test('shows the four goals with their widgets', async () => {
  dreps.mockReturnValue({
    DReps: { data: [{ view: 'drep1abc', given_name: 'Ada' }] },
  });
  actions.mockResolvedValue({
    kind: 'ok',
    data: {
      data: [
        {
          id: 'gov_action1x',
          title: 'Raise the limit',
          status: 'voting',
          type: null,
          expirationDate: '2027-01-04T00:00:00Z',
          expirationEpoch: 1,
        },
      ],
    },
  });
  surveys.mockResolvedValue({
    kind: 'ok',
    data: {
      data: [
        {
          tx_hash: 'ab',
          survey_index: 0,
          title: 'Budget priorities',
          valid: true,
          status: 'open',
          final: false,
        },
      ],
    },
  });
  const { container } = show();
  for (const name of ['Delegate', 'Follow', 'Take part', 'Understand'])
    expect(screen.getByRole('region', { name })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ada' })).toHaveAttribute(
    'href',
    '/dreps/drep1abc',
  );
  expect(
    await screen.findByRole('link', { name: 'Raise the limit' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Voting closes Jan 4')).toBeInTheDocument();
  expect(
    await screen.findByRole('link', { name: 'Budget priorities' }),
  ).toHaveAttribute('href', '/cardano-governance-surveys/ab/0');
  await expectNoAxeViolations(container);
});

test('keeps the links when no widget data can be loaded', async () => {
  dreps.mockReturnValue({ DReps: undefined });
  actions.mockRejectedValue(new Error('down'));
  surveys.mockResolvedValue({ kind: 'error' });
  show();
  await vi.waitFor(() => expect(surveys).toHaveBeenCalled());
  expect(screen.queryByText('DReps to explore')).not.toBeInTheDocument();
  expect(screen.queryByText('Closing soon')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'DRep directory' })).toHaveAttribute(
    'href',
    '/dreps/list',
  );
});

test('leaves out a survey whose close has passed', async () => {
  dreps.mockReturnValue({ DReps: undefined });
  actions.mockResolvedValue({ kind: 'ok', data: { data: [] } });
  const row = {
    tx_hash: 'ab',
    survey_index: 0,
    valid: true,
    status: 'open',
    final: false,
  };
  surveys.mockResolvedValue({
    kind: 'ok',
    data: {
      data: [
        { ...row, title: 'Closed by time', closes_at: 1 },
        { ...row, survey_index: 1, title: 'Still open', closes_at: null },
      ],
    },
  });
  show();
  expect(
    await screen.findByRole('link', { name: 'Still open' }),
  ).toBeInTheDocument();
  expect(screen.queryByText('Closed by time')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Become a DRep' })).toHaveAttribute(
    'href',
    '/dreps/register',
  );
  expect(
    screen.getByRole('link', { name: 'Delegation analytics' }),
  ).toHaveAttribute('href', '/analytics/delegation');
});
