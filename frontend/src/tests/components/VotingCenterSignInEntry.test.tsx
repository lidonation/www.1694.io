import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { DelegatorRecord } from '@/components/votingCenter/DelegatorRecord';
import { NotADrep } from '@/components/votingCenter/NotADrep';
import { governanceSessionKey } from '@/components/votingCenter/useVotingCenter';
import {
  getRoleMenuState,
  resetRoleMenuForTests,
} from '@/components/roles/roleMenu';
import en from '../../../messages/en.json';

const api = vi.hoisted(() => ({ get: vi.fn(), delete: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: false, accountInfo: null }),
}));

function renderPage(
  view: ReactElement,
  seed: (client: QueryClient) => void = () => {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  seed(client);
  const result = render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {view}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { ...result, client };
}

beforeEach(() => {
  vi.resetAllMocks();
  resetRoleMenuForTests();
  api.get.mockRejectedValue({ isAxiosError: true, response: { status: 401 } });
});

test.each([false, true])(
  'DRep refusal opens the existing role picker (signed in: %s)',
  (signedIn) => {
    renderPage(<NotADrep signedIn={signedIn} />);
    fireEvent.click(
      screen.getByRole('button', { name: en.votingCenter.refused.signIn }),
    );
    expect(getRoleMenuState()).toMatchObject({
      menuOpen: true,
      view: 'roles',
      signingIn: null,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: en.drepRegistration.title }),
    ).toHaveAttribute('href', '/en/dreps/register');
  },
);

test('record sign-in opens the global role picker, not another page', async () => {
  renderPage(<DelegatorRecord />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: en.votingCenter.record.signInLink,
    }),
  );
  expect(getRoleMenuState()).toMatchObject({
    menuOpen: true,
    view: 'roles',
    signingIn: null,
  });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.get.mock.calls.map(([path]) => path)).toEqual([
    '/auth/governance/session',
  ]);
});

test('record responds to shared role-session updates without navigating', async () => {
  const { client } = renderPage(<DelegatorRecord />);
  await screen.findByText(en.votingCenter.record.signIn);
  await act(async () => {
    client.setQueryData(governanceSessionKey, {
      role: 'drep',
      credential: 'drep1fixture',
    });
  });
  expect(
    await screen.findByText(en.votingCenter.record.wrongRole),
  ).toBeInTheDocument();
  expect(
    screen.queryByText(en.votingCenter.record.signIn),
  ).not.toBeInTheDocument();
});

test('no role cookie reads as signed out and drops what the last role loaded', async () => {
  api.get.mockResolvedValue({ status: 204, data: '' });
  const { client } = renderPage(<DelegatorRecord />, (queries) =>
    queries.setQueryData(['voting-center', 'drep1fixture'], 'PRIVATE'),
  );
  expect(
    await screen.findByText(en.votingCenter.record.signIn),
  ).toBeInTheDocument();
  expect(client.getQueryData(governanceSessionKey)).toBeNull();
  expect(
    client.getQueryData(['voting-center', 'drep1fixture']),
  ).toBeUndefined();
});

test('record session failures retain retry rather than offering sign-in', async () => {
  api.get.mockRejectedValue({ isAxiosError: true, response: { status: 503 } });
  renderPage(<DelegatorRecord />);
  expect(
    await screen.findByRole('button', { name: en.votingCenter.record.retry }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: en.votingCenter.record.signInLink }),
  ).not.toBeInTheDocument();
});

test.each(['drep', 'spo', 'committee'])(
  'record refuses a %s role without loading protected records',
  async (role) => {
    api.get.mockResolvedValue({ data: { role, credential: 'fixture' } });
    renderPage(<DelegatorRecord />);
    expect(
      await screen.findByText(en.votingCenter.record.wrongRole),
    ).toBeInTheDocument();
    expect(api.get.mock.calls.map(([path]) => path)).toEqual([
      '/auth/governance/session',
    ]);
  },
);

test('a delegator role proved in the global modal unlocks the existing record query', async () => {
  const { client } = renderPage(<DelegatorRecord />);
  await screen.findByRole('button', {
    name: en.votingCenter.record.signInLink,
  });
  api.get.mockImplementation((path) =>
    path === '/voting-center/record'
      ? Promise.reject({ isAxiosError: true, response: { status: 403 } })
      : Promise.resolve({ data: { replies: [], hasMore: false } }),
  );
  await act(async () => {
    client.setQueryData(governanceSessionKey, {
      role: 'delegator',
      credential: 'stake_test1fixture',
    });
  });
  expect(
    await screen.findByText(en.votingCenter.record.noDelegation, {
      exact: false,
    }),
  ).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith(
    '/voting-center/record',
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
});
