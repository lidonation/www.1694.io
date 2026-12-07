import {
  render,
  screen,
  within,
  waitFor,
  fireEvent,
} from '@testing-library/react';

import { act } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityWalletsContent } from '@/components/entities/EntityWallets';
import rows from '../../../../cypress/fixtures/entity-wallet-links.json';
import en from '../../../../messages/en.json';
import profile from '../../../../cypress/fixtures/entity-profile.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/services/requests/actionTies', async (original) => ({
  ...(await original<typeof import('@/services/requests/actionTies')>()),
  listPendingTies: vi.fn(async () => []),
}));
const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
function view(
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale="en"
          messages={en}
          timeZone="UTC"
          now={new Date('2026-12-05T12:00:00Z')}
        >
          <EntityWalletsContent slug="kijani-labs" name="Kijani Labs" />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  };
}
afterEach(() => vi.unstubAllGlobals());
test('seven states, public row reuse, state-specific available withdrawal controls and literal reasons', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => respond(rows)),
  );
  const { container } = view();
  await screen.findByText('Linked');
  for (const name of [
    'Proof pending',
    'Proof failed',
    'Waiting for a person at Lido Nation',
    'Withdrawn',
    'Revoked by Lido Nation',
  ])
    expect(screen.getByText(name)).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Withdraw link' })).toHaveLength(
    2,
  );
  expect(container.querySelectorAll('[data-linked-wallet]')).toHaveLength(2);
  expect(screen.getByText('We moved the deposit address')).toHaveAttribute(
    'translate',
    'no',
  );
  expect(screen.getByText(/Another address signed/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Continue' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Start again' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Prove again' })).toBeVisible();
  await expectNoAxeViolations(container);
});
test('chooser shows address kinds and only their method; every address continues to its own method; private request last', async () => {
  const options = [
    'key',
    'native_script',
    'plutus_script',
    'unknown_script',
  ].map((kind, i) => ({
    action: {
      ...rows[0].action,
      ref: `${'a'.repeat(64)}#${i}`,
      title: `Action ${i}`,
    },
    stakeAddress: rows[0].stakeAddress,
    kind,
    route: ['signed_message', 'transaction', 'person', 'person'][i],
    rewardAccount: null,
    sharedWithActions: 0,
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) =>
      respond(String(url).endsWith('/actions') ? options : []),
    ),
  );
  view();
  const user = {
    click: async (element: HTMLElement) => {
      fireEvent.click(element);
    },
    keyboard: async (_key: string) => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    },
    type: async (element: HTMLElement, value: string) => {
      fireEvent.input(element, { target: { value } });
    },
  };
  const trigger = await screen.findByRole('button', { name: 'Link a wallet' });
  await user.click(trigger);
  const dialog = await screen.findByRole('dialog', {
    name: 'Choose the governance action',
  });
  await within(dialog).findByText('Action 0');
  expect(
    within(dialog).getByText('Key address · Signed message · no fee'),
  ).toBeVisible();
  expect(
    within(dialog).getByText(
      'Native script address · On-chain transaction · network fee',
    ),
  ).toBeVisible();
  expect(
    within(dialog).queryByRole('button', { name: /Sign|Issue|Choose Action/ }),
  ).toBeNull();
  expect(
    within(dialog).getByRole('button', {
      name: 'An action that is not listed',
    }),
  ).not.toHaveAttribute('href');
  // Each address has its one method: a key signs, a script answers with its own transaction.
  expect(
    within(dialog).getAllByRole('button', { name: 'Continue' }),
  ).toHaveLength(4);
  expect(within(dialog).queryByText(/not available yet/)).toBeNull();
  expect(within(dialog).getByRole('heading', { level: 2 })).toHaveFocus();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
});
test('withdrawal requires a reason; cancel changes nothing; failure retains input; success evicts public snapshots', async () => {
  let fail = true;
  const fetcher = vi.fn(async (_url, init) => {
    if (init?.method === 'POST') {
      if (fail) return respond({}, 503);
      return respond({
        ...rows[0],
        state: 'withdrawn',
        endedAt: '2026-12-05T12:00:00Z',
        reason: 'Moved funds',
      });
    }
    return respond(
      String(_url).endsWith('/entities/kijani-labs') ? profile : [rows[0]],
    );
  });
  vi.stubGlobal('fetch', fetcher);
  const client = new QueryClient();
  client.setQueryData(['entity-profile', 'kijani-labs'], {
    stale: 'public link',
  });
  client.setQueryData(['entity-record', 'kijani-labs', 1], { stale: 'record' });
  view(client);
  const user = {
    click: async (element: HTMLElement) => {
      fireEvent.click(element);
    },
    keyboard: async (_key: string) => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    },
    type: async (element: HTMLElement, value: string) => {
      fireEvent.input(element, { target: { value } });
    },
  };
  const trigger = await screen.findByRole('button', { name: 'Withdraw link' });
  await user.click(trigger);
  let dialog = screen.getByRole('dialog', { name: 'Withdraw a link' });
  expect(
    within(dialog).getByRole('button', { name: 'Confirm withdrawal' }),
  ).toBeDisabled();
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await screen.findByText('Nothing was changed');
  expect(
    fetcher.mock.calls.filter(([, init]) => init?.method === 'POST'),
  ).toHaveLength(0);
  await user.click(trigger);
  dialog = screen.getByRole('dialog', { name: 'Withdraw a link' });
  const reason = within(dialog).getByRole('textbox', { name: 'Reason' });
  await user.type(reason, 'Moved funds');
  await user.click(
    within(dialog).getByRole('button', { name: 'Confirm withdrawal' }),
  );
  await within(dialog).findByText(/Could not confirm/);
  expect(reason).toHaveValue('Moved funds');
  fail = false;
  await user.click(
    within(dialog).getByRole('button', { name: 'Confirm withdrawal' }),
  );
  await screen.findByText(
    'Link withdrawn. The Record keeps the date and your reason.',
  );
  expect(client.getQueryData(['entity-profile', 'kijani-labs'])).toEqual({
    status: 'found',
    value: profile,
  });
  expect(
    client.getQueryData(['entity-record', 'kijani-labs', 1]),
  ).toBeUndefined();
});
test('load error is not none yet; retry reads again; an unmounted late read cannot restore private data', async () => {
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => (fail ? respond({}, 404) : respond([]))),
  );
  const result = view();
  await screen.findByRole('button', { name: 'Try again' });
  expect(screen.queryByText('No wallets linked yet')).toBeNull();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('No wallets linked yet');
  result.unmount();
  await waitFor(() =>
    expect(
      result.client.getQueriesData({ queryKey: ['entity-wallet-links'] }),
    ).toHaveLength(0),
  );
});

const agent = createAgent();
test('agent-visible controls are named and withdrawal requires human confirmation', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => respond([rows[0]])),
  );
  view();
  await screen.findByRole('button', { name: 'Link a wallet' });
  for (const entry of agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more'))
    expect(entry.label).toBeTruthy();
  const labels = agent.snapshot().map((entry) => entry.label);
  expect(labels).toContain('Link a wallet');
  await act(async () => {
    expect(
      (await agent.act({ steps: [{ ref: 'Withdraw link', action: 'press' }] }))
        .ok,
    ).toBe(true);
  });
  const dialog = screen.getByRole('dialog', { name: 'Withdraw a link' });
  expect(
    within(dialog).getByRole('button', { name: 'Confirm withdrawal' }),
  ).toHaveAttribute('data-agent-confirm');
  expect(
    within(dialog).getByRole('textbox', { name: 'Reason' }),
  ).toHaveAttribute('required');
});

test('an older private refetch cannot restore a successfully withdrawn link', async () => {
  let finish: (r: Response) => void = () => {};
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (init?.method === 'POST')
        return respond({
          ...rows[0],
          state: 'withdrawn',
          endedAt: '2026-12-05T12:00:00Z',
          reason: 'Moved funds',
        });
      if (String(url).endsWith('/entities/kijani-labs'))
        return respond(profile);
      if (++reads === 1) return respond([rows[0]]);
      return new Promise<Response>((resolve) => {
        finish = resolve;
      });
    }),
  );
  const { client } = view();
  fireEvent.click(await screen.findByRole('button', { name: 'Withdraw link' }));
  fireEvent.input(screen.getByRole('textbox', { name: 'Reason' }), {
    target: { value: 'Moved funds' },
  });
  let refresh: Promise<void>;
  await act(async () => {
    refresh = client.refetchQueries({ queryKey: ['entity-wallet-links'] });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm withdrawal' }));
  await screen.findByText(
    'Link withdrawn. The Record keeps the date and your reason.',
  );
  await act(async () => {
    finish(respond([rows[0]]));
    await refresh;
  });
  expect(screen.queryByRole('button', { name: 'Withdraw link' })).toBeNull();
  expect(screen.getByText('Withdrawn')).toBeVisible();
});
