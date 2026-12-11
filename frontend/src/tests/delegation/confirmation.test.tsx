import { setPreference, resetPreferences } from '@/lib/preferences/store';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import messages from '../../../messages/en.json';
import { DelegationConfirmation } from '@/components/organisms/DelegationConfirmation';
const state = vi.hoisted(() => ({
  current: null as any,
  error: false,
  loading: false,
  targetLoading: false,
  protocol: { key_deposit: '3500000' },
  target: {
    metadata: { json_metadata: { body: { givenName: 'Ada Lovelace' } } },
  },
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => ({
    currentDelegation: state.current,
    isCurrentDelegationError: state.error,
    isCurrentDelegationLoading: state.loading,
  }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: (id: string) => ({
    isDRepLoading: id === 'target' && state.targetLoading,
    dRep:
      id === 'target'
        ? state.target
        : {
            metadata: {
              json_metadata: { body: { givenName: 'Grace Hopper' } },
            },
          },
  }),
}));
vi.mock('@/services/requests/getEpochParams', () => ({
  default: vi.fn(async () => state.protocol),
}));
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import getEpochParams from '@/services/requests/getEpochParams';
function mount(overrides = {}) {
  const props = {
    targetId: 'target',
    isRetired: false,
    stakeKey: 'stakehex',
    stakeAddress: 'stake1test',
    registrationRequired: false,
    autoSign: true,
    onContinue: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={messages}>
        <DelegationConfirmation {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return props;
}
beforeEach(() => {
  state.current = null;
  state.error = false;
  state.loading = false;
  state.targetLoading = false;
});
test('confirmation names the destination, full ID, network and no delegation; Cancel never continues', async () => {
  const agent = createAgent();
  const p = mount();
  expect(await screen.findByText('Nobody yet')).toBeVisible();
  expect(screen.getByRole('dialog')).toHaveAccessibleName(
    'Delegate to Ada Lovelace?',
  );
  expect(screen.getByText('target')).toBeVisible();
  expect(screen.getByText('Transaction · network fee')).toBeVisible();
  await waitFor(() => expect(screen.getByRole('heading')).toHaveFocus());
  expect(
    agent
      .snapshot()
      .filter((x) => !x.offPage && x.component !== 'more')
      .every((x) => Boolean(x.label)),
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(p.onCancel).toHaveBeenCalledOnce();
  expect(p.onContinue).not.toHaveBeenCalled();
});
test('replacement names the current DRep and pins the actual protocol deposit, with a one-shot continue', async () => {
  state.current = { drep_view: 'current' };
  setPreference('adaAmounts', 'short');
  const p = mount({ registrationRequired: true });
  expect(await screen.findByRole('img', { name: '₳\u00a03.50' })).toBeVisible();
  expect(
    screen.getByText(/replacing your delegation to Grace Hopper/),
  ).toBeVisible();
  const button = screen.getByRole('button', { name: 'Continue in wallet' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(p.onContinue).toHaveBeenCalledTimes(1);
  expect(p.onContinue.mock.calls[0][0].protocolParams.key_deposit).toBe(
    '3500000',
  );
  resetPreferences();
});
test('retired warning offers a safe primary exit, then explicit confirmation before sending', async () => {
  const p = mount({ isRetired: true });
  expect(await screen.findByText('A retired DRep does not vote')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Delegate anyway' }));
  expect(p.onContinue).not.toHaveBeenCalled();
  expect(
    await screen.findByRole('heading', { name: 'Delegate to Ada Lovelace?' }),
  ).toBeVisible();
});
test.each(['error', 'loading'])(
  'unavailable current delegation (%s) blocks continuation rather than claiming nobody yet',
  async (kind) => {
    state[kind as 'error' | 'loading'] = true;
    mount();
    expect(
      screen.getByRole('button', { name: 'Continue in wallet' }),
    ).toBeDisabled();
    expect(screen.queryByText('Nobody yet')).not.toBeInTheDocument();
  },
);
test('the existing own-DRep retirement certificate and refund are disclosed', async () => {
  mount({ ownDrepRetirement: { id: 'own-drep', deposit: '500000000' } });
  expect(
    await screen.findByText('Your own DRep registration will be retired'),
  ).toBeVisible();
  expect(screen.getByRole('img', { name: '₳\u00a0500.00' })).toBeVisible();
});
test('Continue waits for the target DRep, so a retired flag from the lookup cannot be skipped', async () => {
  state.targetLoading = true;
  mount();
  await waitFor(() => expect(getEpochParams).toHaveBeenCalled());
  await act(async () => {});
  expect(
    screen.getByRole('button', { name: 'Continue in wallet' }),
  ).toBeDisabled();
});
test('deposits are formatted in the active locale', async () => {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="de" messages={messages}>
        <DelegationConfirmation
          targetId="target"
          isRetired={false}
          stakeKey="stakehex"
          stakeAddress="stake1test"
          registrationRequired={false}
          autoSign
          ownDrepRetirement={{ id: 'own-drep', deposit: '500500000' }}
          onContinue={vi.fn()}
          onCancel={vi.fn()}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole('img', { name: '₳\u00a0500,50' }),
  ).toBeVisible();
});

const match = {
  stakeAddress: 'stake1test',
  currentId: 'current',
  currentScore: { percentage: 86, matchedActions: 12, sharedActions: 14 },
  targetScore: { percentage: 93, matchedActions: 13, sharedActions: 14 },
};

test('match replacement opens a review with both scores before explicit wallet continuation', async () => {
  state.current = { drep_view: 'current' };
  const props = mount({ match });
  expect(await screen.findByText('86%, 12 of 14 shared actions')).toBeVisible();
  expect(screen.getByText('93%, 13 of 14 shared actions')).toBeVisible();
  expect(screen.getByText('What changes')).toBeVisible();
  expect(props.onContinue).not.toHaveBeenCalled();
  const button = screen.getByRole('button', { name: 'Continue in wallet' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  expect(props.onContinue).toHaveBeenCalledOnce();
});

test('match replacement cannot proceed when the current delegation changed', async () => {
  state.current = { drep_view: 'different' };
  const props = mount({ match });
  expect(
    await screen.findByText(
      'Your current delegation has changed since you opened this review. Close this dialog and start again.',
    ),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Continue in wallet' }),
  ).toBeDisabled();
  expect(props.onContinue).not.toHaveBeenCalled();
});

test('a retirement found after opening from Match requires acknowledgement before review', async () => {
  state.current = { drep_view: 'current' };
  const target = state.target;
  state.target = { ...target, ...{ retired: true } };
  try {
    const props = mount({ match });
    expect(
      await screen.findByText('A retired DRep does not vote'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Continue in wallet' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delegate anyway' }));
    expect(await screen.findByText('What changes')).toBeVisible();
    expect(props.onContinue).not.toHaveBeenCalled();
  } finally {
    state.target = target;
  }
});
