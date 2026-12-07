import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { DrepMatchPanel } from '@/components/votingCenter/DrepMatchPanel';
import messages from '../../../../messages/en.json';

const mocks = vi.hoisted(() => ({ read: vi.fn(), delegate: vi.fn() }));
vi.mock('@/services/requests/drepMatch', () => ({
  getDrepMatches: mocks.read,
}));
vi.mock('@/hooks/useDelegateToDRep', () => ({
  useDelegateTodRep: () => ({ delegate: mocks.delegate }),
}));
vi.mock('@/navigation', () => ({ Link: 'a' }));

function mount(client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <DrepMatchPanel
          credential="stake_test1fixture"
          currentId="current"
          closedAnswers={3}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
beforeEach(() => vi.resetAllMocks());

test('reports too few shared actions without delegation buttons', async () => {
  mocks.read.mockResolvedValue([]);
  mount();
  expect(
    await screen.findByText(/You answered 3 closed actions/),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /Redelegate/ }),
  ).not.toBeInTheDocument();
});

test('marks the current DRep in rank order and passes match figures to delegation review', async () => {
  const match = { percentage: 86, matchedActions: 12, sharedActions: 14 };
  mocks.read.mockResolvedValue([
    { view: 'target', given_name: 'New name', match },
    {
      view: 'current',
      given_name: 'Current name',
      match: { percentage: 80, matchedActions: 4, sharedActions: 5 },
    },
  ]);
  mount();
  expect(await screen.findByText('86%, 12 of 14 shared actions')).toBeVisible();
  expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Your DRep');
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(
    screen.getByRole('button', { name: 'Redelegate to New name' }),
  );
  expect(mocks.delegate).toHaveBeenCalledExactlyOnceWith('target', {
    match: {
      stakeAddress: 'stake_test1fixture',
      currentId: 'current',
      currentScore: expect.objectContaining({ percentage: 80 }),
      targetScore: match,
    },
  });
});

test('reports a failed request and recovers on retry', async () => {
  mocks.read
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce([]);
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not load DRep matches',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/Too few shared actions/)).toBeVisible();
});

test('keeps ranked matches visible during a background refetch', async () => {
  const row = {
    view: 'target',
    given_name: 'New name',
    match: { percentage: 86, matchedActions: 12, sharedActions: 14 },
  };
  let resolve: (value: unknown) => void = () => {};
  mocks.read
    .mockResolvedValueOnce([row])
    .mockReturnValueOnce(new Promise((done) => (resolve = done)));
  const client = new QueryClient();
  mount(client);
  expect(await screen.findByText('86%, 12 of 14 shared actions')).toBeVisible();
  void client.refetchQueries();
  await waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(2));
  expect(screen.getByText('86%, 12 of 14 shared actions')).toBeVisible();
  resolve([row]);
});
