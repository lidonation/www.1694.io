import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EntityWalletsContent } from '@/components/entities/EntityWallets';
import en from '../../../../messages/en.json';
import de from '../../../../messages/de.json';
import { expectNoAxeViolations } from '../ui/helpers';

const wallet = vi.hoisted(() => ({
  signData: vi.fn(),
  signTx: vi.fn(),
  submitTx: vi.fn(),
}));
vi.mock('@/auth/authService', () => ({
  authService: { getWalletApi: () => wallet },
}));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK_ID: 0,
}));

const hash = 'ae39b2246abf2e7fe0adab8fe30c4b6e3e13f030ad36f44f4afd91ec377e9345';
const ref = `${hash}#0`;
const stakeAddress =
  'stake_test17rpglwexamplexxxxxxxxxxxxxxxxxxxxxxxxxxxx2fdvw';
const challengeId = '5d4058f2-4c54-4021-84d1-a002a347c962';
const action = {
  ref,
  id: 'gov_action1example',
  title: 'Open-source audit of the ledger and consensus libraries',
};
const metadata = {
  '1694': {
    entity: 'ent_7q4km2xd',
    action: [hash, 0],
    nonce: '041608b12596a19178d9434cf1a2c4bc',
  },
};
const issuedAt = '2026-12-02T18:40:00.000Z';
const expiresAt = '2026-12-09T18:40:00.000Z';
const option = (kind = 'native_script') => ({
  action,
  stakeAddress,
  kind,
  route: kind === 'native_script' ? 'transaction' : 'person',
  rewardAccount: { registered: false, balance: '0' },
  sharedWithActions: 0,
});
const cost = (kind = 'native_script') => ({
  action,
  stakeAddress,
  kind,
  rewardAccount: { registered: false, balance: '0' },
  feeLovelace: '181385',
  depositLovelace: '2000000',
  chargeLovelace: '0',
  confirmations: 432,
});
const challenge = {
  challengeId,
  stakeAddress,
  kind: 'native_script',
  metadata,
  issuedAt,
  expiresAt,
  cost: {
    feeLovelace: '181385',
    depositLovelace: '2000000',
    chargeLovelace: '0',
  },
  confirmations: 432,
};
const steps = (found: boolean, deep = false) => ({
  metadata,
  txHash: found ? 'c'.repeat(64) : null,
  blockHeight: found ? 4200000 : null,
  blockTime: found ? '2026-12-03T10:00:00.000Z' : null,
  depth: found ? 120 : null,
  confirmations: 432,
  steps: { found, authorised: found, deep },
});
const attempt = (overrides: Record<string, unknown> = {}) => ({
  id: challengeId,
  stakeAddress,
  action,
  kind: 'native_script',
  state: 'proof_pending',
  method: null,
  provedAt: null,
  issuedAt,
  expiresAt,
  failure: null,
  endedAt: null,
  reason: null,
  sharedWithActions: 0,
  transaction: steps(false),
  ...overrides,
});
const linkedRow = {
  ...attempt(),
  id: '5d4058f2-4c54-4021-84d1-a002a347c999',
  state: 'linked',
  method: 'transaction',
  provedAt: '2026-12-05T10:00:00.000Z',
  issuedAt: null,
  expiresAt: null,
  transaction: null,
};

type Api = {
  links: unknown[];
  options?: unknown[];
  cost?: () => Response;
  challenge?: () => Response;
};
/** The wallet-link API by path; `seen` records what the page showed when each request left. */
function stub(api: Api) {
  const seen: { path: string; method: string; text: string }[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'http://api.test').pathname.replace(
      '/entities/kijani-labs/wallet-links',
      '',
    );
    seen.push({
      path,
      method: init?.method ?? 'GET',
      text: document.body.textContent ?? '',
    });
    if (path === '/transaction/cost')
      return api.cost?.() ?? Response.json(cost());
    if (path === '/transaction/challenge')
      return api.challenge?.() ?? Response.json(challenge, { status: 201 });
    if (path === '/actions') return Response.json(api.options ?? [option()]);
    return Response.json(api.links);
  });
  vi.stubGlobal('fetch', fetcher);
  return { fetcher, seen, api };
}
function view(locale: 'en' | 'de' = 'en') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rendered = render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={{ en, de }[locale]}
        timeZone="UTC"
        now={new Date('2026-12-03T12:00:00Z')}
      >
        <EntityWalletsContent slug="kijani-labs" name="Kijani Labs" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  const reread = () =>
    act(() => client.refetchQueries({ queryKey: ['entity-wallet-links'] }));
  return { ...rendered, client, reread };
}
const dialog = () => screen.getByRole('dialog');
async function chooseScriptAction(name = 'Continue') {
  fireEvent.click(await screen.findByRole('button', { name: 'Link a wallet' }));
  const chooser = await screen.findByRole('dialog', {
    name: 'Choose the governance action',
  });
  fireEvent.click(await within(chooser).findByRole('button', { name }));
  return screen.findByRole('dialog', {
    name: 'Prove control with a transaction',
  });
}
const posts = (seen: { path: string; method: string }[]) =>
  seen.filter((call) => call.method === 'POST').map((call) => call.path);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
});
afterEach(() => {
  // A script address is never asked to sign or submit a transaction.
  expect(wallet.signTx).not.toHaveBeenCalled();
  expect(wallet.submitTx).not.toHaveBeenCalled();
  expect(wallet.signData).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Link a wallet: script address (spec 17 section 8.2 step 4)', () => {
  test('cost first: the fee, the refundable deposit and no charge are on screen before the challenge is asked for', async () => {
    const { seen } = stub({ links: [] });
    view();
    const cost = await chooseScriptAction();
    await within(cost).findByText('What it costs');
    expect(posts(seen)).toEqual(['/transaction/cost']);
    expect(cost).toHaveTextContent('Transaction · network fee');
    expect(cost).toHaveTextContent('Cardano Preview');
    expect(cost).toHaveTextContent(
      'The network fee, about ₳ 0.2, paid to the network.',
    );
    expect(cost).toHaveTextContent(
      'This reward account is not registered. Registering it needs a refundable deposit of ₳ 2.',
    );
    expect(cost).toHaveTextContent('1694.io charges nothing.');
    const readers = within(cost)
      .getByText('What readers will see')
      .closest('section')!;
    expect(readers).toHaveTextContent(
      'Controls the address this action’s deposit returns to',
    );
    expect(readers).toHaveTextContent('On-chain transaction');
    expect(readers).toHaveTextContent(
      'This does not show who wrote or submitted the action.',
    );
    await expectNoAxeViolations(document.body);

    fireEvent.click(
      within(cost).getByRole('button', { name: 'Issue the challenge' }),
    );
    await screen.findByRole('dialog', { name: 'Waiting for your transaction' });
    const issue = seen.find((call) => call.path === '/transaction/challenge')!;
    expect(issue.text).toContain('paid to the network');
    expect(issue.text).toContain('1694.io charges nothing.');
    expect(posts(seen)).toEqual([
      '/transaction/cost',
      '/transaction/challenge',
    ]);
  });

  test('a registered reward account has no deposit line; a Plutus address is told a person reads the script', async () => {
    stub({
      links: [],
      options: [option('plutus_script')],
      cost: () =>
        Response.json({
          ...cost('plutus_script'),
          rewardAccount: { registered: true, balance: '0' },
          depositLovelace: null,
        }),
    });
    view();
    const dialog = await chooseScriptAction();
    await within(dialog).findByText('What it costs');
    expect(dialog).not.toHaveTextContent('refundable deposit');
    expect(dialog).toHaveTextContent(
      'This address is a Plutus script: a person at Lido Nation reads the script before any link is published.',
    );
  });

  test('what to include: the kinds, the metadata exactly with a copy control, the 7-day window; nothing is built', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    stub({ links: [] });
    view();
    fireEvent.click(
      within(await chooseScriptAction()).getByRole('button', {
        name: 'Issue the challenge',
      }),
    );
    const include = await screen.findByRole('dialog', {
      name: 'Waiting for your transaction',
    });
    expect(include).toHaveTextContent(
      'One of: a withdrawal of the whole balance of this reward account (₳ 0 if it is empty), a delegation, a deregistration, or a registration that carries a deposit.',
    );
    const code = include.querySelector('[data-transaction-metadata]')!;
    expect(code.textContent).toBe(JSON.stringify(metadata, null, 2));
    expect(code).toHaveAttribute('translate', 'no');
    fireEvent.click(
      within(include).getByRole('button', { name: 'Copy metadata' }),
    );
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(JSON.stringify(metadata, null, 2)),
    );
    expect(include).toHaveTextContent(
      'Expires 9 December 2026 (7 days after it was issued).',
    );
    expect(include).toHaveTextContent('6 days left.');
    expect(include).toHaveTextContent(
      '1694.io shows what to include and does not build, sign or submit it.',
    );
    expect(within(include).getByText('What readers will see')).toBeVisible();
    expect(within(include).getByText('Watching the chain…')).toHaveAttribute(
      'role',
      'status',
    );
    await expectNoAxeViolations(document.body);
  });

  test('closing keeps the challenge; reopening from Proof pending shows the same one and its remaining time, without a new request', async () => {
    const { api, seen } = stub({ links: [] });
    const { reread } = view();
    fireEvent.click(
      within(await chooseScriptAction()).getByRole('button', {
        name: 'Issue the challenge',
      }),
    );
    const first = await screen.findByRole('dialog', {
      name: 'Waiting for your transaction',
    });
    const shown = first.querySelector(
      '[data-transaction-metadata]',
    )!.textContent;
    api.links = [attempt()];
    // The footer's Close, after the dialog's own close control.
    fireEvent.click(within(first).getAllByRole('button', { name: 'Close' })[1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      screen.getByText(
        'The challenge stays open until it expires. Continue from its Proof pending row.',
      ),
    ).toBeVisible();
    await reread();
    vi.setSystemTime(new Date('2026-12-08T20:00:00Z'));
    const before = posts(seen).length;
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    const again = await screen.findByRole('dialog', {
      name: 'Waiting for your transaction',
    });
    expect(
      again.querySelector('[data-transaction-metadata]')!.textContent,
    ).toBe(shown);
    expect(again).toHaveTextContent('22 hours left.');
    expect(posts(seen)).toHaveLength(before);
  });

  test('the links are read again every 30 seconds only while a challenge is shown', async () => {
    vi.useFakeTimers({
      toFake: [
        'Date',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
      shouldAdvanceTime: true,
    });
    vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
    const { fetcher } = stub({ links: [] });
    view();
    const reads = () =>
      fetcher.mock.calls.filter(
        ([url, init]) =>
          (init?.method ?? 'GET') === 'GET' &&
          new URL(url, 'http://api.test').pathname ===
            '/entities/kijani-labs/wallet-links',
      ).length;
    const cost = await chooseScriptAction();
    await within(cost).findByText('What it costs');
    const before = reads();
    expect(before).toBeGreaterThan(0);
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(reads()).toBe(before);
    fireEvent.click(
      within(cost).getByRole('button', { name: 'Issue the challenge' }),
    );
    await screen.findByRole('dialog', { name: 'Waiting for your transaction' });
    const issued = reads();
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(reads()).toBeGreaterThan(issued);
  });

  test('transaction found: three steps, the depth against 432 blocks, and the transaction', async () => {
    stub({ links: [attempt({ transaction: steps(true) })] });
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    const found = await screen.findByRole('dialog', {
      name: 'Transaction found',
    });
    const list = within(found).getByRole('list', {
      name: 'Checks on the transaction',
    });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'DoneFound in a block',
      'DoneAuthorised by the return address',
      'WaitingDeep enough not to be rolled back120 of 432 blocks',
    ]);
    expect(found).toHaveTextContent('cccccccccccccccc…cccccccc');
    await expectNoAxeViolations(document.body);
  });

  test('the dialog follows the chain: found, then linked by transaction, as the public will see it', async () => {
    const { api } = stub({ links: [attempt()] });
    const { reread } = view();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByRole('dialog', { name: 'Waiting for your transaction' });
    api.links = [attempt({ transaction: steps(true) })];
    await reread();
    await screen.findByRole('dialog', { name: 'Transaction found' });
    api.links = [linkedRow];
    await reread();
    const linked = await screen.findByRole('dialog', { name: 'Wallet linked' });
    expect(linked).toHaveTextContent(
      'The link is on your profile now. You can withdraw it at any time from Linked wallets.',
    );
    const row = linked.querySelector('[data-linked-wallet]')!;
    expect(row).toHaveTextContent('On-chain transaction');
    expect(row).toHaveTextContent('Proved 5 December 2026');
    expect(row).toHaveTextContent(action.title);
    fireEvent.click(within(linked).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // The tab's own row reads as a transaction, too.
    expect(document.querySelector('[data-linked-wallet]')).toHaveTextContent(
      'On-chain transaction',
    );
  });

  test.each([
    [
      'not_authorised',
      'It carries the right metadata, but the return address did not have to authorise it: a payment, or a registration without a deposit, can be made by anyone. Nothing was linked.',
    ],
    [
      'metadata_differs',
      'Its metadata under label 1694 is not exactly the challenge. Nothing was linked. Start again and copy the metadata exactly.',
    ],
    [
      'rolled_back',
      'Its block was rolled back after the challenge expired. Nothing was linked. Start again for a new challenge.',
    ],
    [
      'challenge_expired',
      'No transaction carrying the challenge was found before it expired. Nothing was linked. Start again for a new challenge.',
    ],
  ])(
    'refused (%s): why in a sentence, and what to do',
    async (failure, sentence) => {
      const { api } = stub({ links: [attempt()] });
      const { reread } = view();
      fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
      await screen.findByRole('dialog', {
        name: 'Waiting for your transaction',
      });
      api.links = [attempt({ state: 'proof_failed', failure })];
      await reread();
      const refused = await screen.findByRole('dialog', {
        name: 'That transaction does not prove control',
      });
      expect(within(refused).getByRole('alert')).toHaveTextContent(
        `Proof failed${sentence}`,
      );
      expect(
        within(refused).getByRole('button', { name: 'Start again' }),
      ).toBeVisible();
    },
  );

  test('a failed row starts again with the cost, never a new challenge straight away', async () => {
    const { seen } = stub({
      links: [attempt({ state: 'proof_failed', failure: 'not_authorised' })],
    });
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'Start again' }));
    await within(
      await screen.findByRole('dialog', {
        name: 'Prove control with a transaction',
      }),
    ).findByText('What it costs');
    expect(posts(seen)).toEqual(['/transaction/cost']);
  });

  test('refused while open: the dialog says why, and a reviewer’s words are quoted as written', async () => {
    const { api } = stub({ links: [attempt()] });
    const { reread } = view();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByRole('dialog', { name: 'Waiting for your transaction' });
    api.links = [attempt({ state: 'proof_failed', failure: 'not_authorised' })];
    await reread();
    const refused = await screen.findByRole('dialog', {
      name: 'That transaction does not prove control',
    });
    expect(within(refused).getByRole('alert')).toHaveTextContent(
      'Proof failed' +
        'It carries the right metadata, but the return address did not have to authorise it',
    );
    api.links = [
      attempt({
        state: 'proof_failed',
        failure: 'refused_by_reviewer',
        reason: 'The script also lets a second key spend.',
      }),
    ];
    await reread();
    await waitFor(() =>
      expect(dialog()).toHaveTextContent(
        'The reason, in the reviewer’s words: “The script also lets a second key spend.”',
      ),
    );
    expect(
      within(dialog()).getByText('The script also lets a second key spend.'),
    ).toHaveAttribute('translate', 'no');
    fireEvent.click(
      within(dialog()).getByRole('button', { name: 'Start again' }),
    );
    await screen.findByRole('dialog', {
      name: 'Prove control with a transaction',
    });
  });

  test('Plutus: once found and deep, no link is published until a person has read the script', async () => {
    const { api } = stub({
      links: [attempt({ kind: 'plutus_script', transaction: steps(true) })],
    });
    const { reread } = view();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByRole('dialog', { name: 'Transaction found' });
    api.links = [
      attempt({
        kind: 'plutus_script',
        state: 'waiting_for_person',
        transaction: steps(true, true),
      }),
    ];
    await reread();
    const person = await screen.findByRole('dialog', {
      name: 'A person at Lido Nation will review this',
    });
    expect(person).toHaveTextContent('Reviewed by a person');
    expect(person).toHaveTextContent(
      'This address is a Plutus script. Such a script can be written so that anyone may withdraw from it, so a transaction alone proves nothing. A reviewer reads the script first. No link is published until they decide.',
    );
    expect(person).toHaveTextContent('Deposit return address');
    await expectNoAxeViolations(document.body);
  });

  test.each([
    [
      503,
      'method_unavailable',
      'Linking with a transaction is not available on this network yet.',
      false,
    ],
    [
      503,
      'chain_unavailable',
      'The chain could not be read just now. Try again in a few minutes.',
      true,
    ],
    [
      429,
      'too_many_challenges',
      'This entity already has five open challenges.',
      false,
    ],
  ] as const)(
    'a %i %s answer says why and that nothing was issued',
    async (status, code, words, retry) => {
      const { seen } = stub({
        links: [],
        cost: () => Response.json({ code }, { status }),
      });
      view();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Link a wallet' }),
      );
      const chooser = await screen.findByRole('dialog', {
        name: 'Choose the governance action',
      });
      fireEvent.click(
        await within(chooser).findByRole('button', { name: 'Continue' }),
      );
      const failed = await screen.findByRole('alert');
      expect(failed).toHaveTextContent(`Nothing was issued${words}`);
      expect(
        within(dialog()).queryAllByRole('button', { name: 'Try again' }),
      ).toHaveLength(retry || code === 'too_many_challenges' ? 1 : 0);
      expect(posts(seen)).toEqual(['/transaction/cost']);
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(screen.getByText('Nothing was linked.')).toBeVisible();
    },
  );

  test('German copy, with the metadata left exactly as issued', async () => {
    stub({ links: [attempt()] });
    view('de');
    fireEvent.click(await screen.findByRole('button', { name: 'Weiter' }));
    const include = await screen.findByRole('dialog', {
      name: 'Wir warten auf Ihre Transaktion',
    });
    expect(
      include.querySelector('[data-transaction-metadata]')!.textContent,
    ).toBe(JSON.stringify(metadata, null, 2));
    expect(include).toHaveTextContent('Genau diese Metadaten:');
  });
});

test('no code path from these dialogs can ask a wallet for a transaction', () => {
  const sources = [
    'components/entities/EntityWalletTransaction.tsx',
    'components/entities/EntityWallets.tsx',
    'services/requests/entityWalletLinks.ts',
    'lib/entityWalletLinks.ts',
  ].map((file) => readFileSync(resolve(__dirname, '../../../', file), 'utf8'));
  for (const source of sources) {
    expect(source).not.toMatch(/\bsignTx\b|\bsubmitTx\b|getWalletApi/);
    expect(source).not.toMatch(/@\/auth\/authService|cardanoSigner/);
  }
});
