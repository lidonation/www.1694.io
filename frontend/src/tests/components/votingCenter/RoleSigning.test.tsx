import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { RoleSigning } from '@/components/votingCenter/RoleSigning';
import type {
  SigningActions,
  SigningLoad,
  SigningTransaction,
} from '@/components/votingCenter/roleSigning.types';
import en from '../../../../messages/en.json';

const signature = 'a'.repeat(128);
const publicKey = 'b'.repeat(64);
function transaction(
  n: number,
  patch: Partial<SigningTransaction> = {},
): SigningTransaction {
  const txHash = n.toString(16).padStart(64, '0');
  return {
    txHash,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    feeLovelace: '200000',
    votes: [{ action: `${txHash}#0`, choice: 'yes', title: `Proposal ${n}` }],
    state: 'awaiting_signature',
    file: {
      name: `vote-${n}.json`,
      envelope: { type: 'Tx ConwayEra', description: '', cborHex: '00' },
    },
    commands: {
      sign: `cardano-signer sign --data-hex ${txHash} --secret-key cold.skey --json`,
      txid: `cardano-cli conway transaction txid --tx-file vote-${n}.json`,
      witness: `cardano-cli conway transaction witness --tx-body-file vote-${n}.json`,
    },
    ...patch,
  };
}
function show(load: SigningLoad, overrides: Partial<SigningActions> = {}) {
  const actions = {
    verify: vi.fn().mockResolvedValue(undefined),
    send: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <RoleSigning load={load} actions={actions} />
    </NextIntlClientProvider>,
  );
  return actions;
}
function loaded(
  transactions: SigningTransaction[],
  reopened = false,
): SigningLoad {
  return { state: 'loaded', batch: { id: 'one', transactions, reopened } };
}
afterEach(() => {
  vi.useRealTimers();
});

function paste(index: number) {
  const section = screen
    .getAllByRole('heading', { name: /^Transaction \d+ of/ })
    [index].closest('section')!;
  const card = within(section);
  fireEvent.input(card.getByLabelText('Paste signature JSON'), {
    target: { value: JSON.stringify({ signature, publicKey }) },
  });
  fireEvent.click(card.getByRole('button', { name: 'Check signature' }));
}

test('states the exact fee to be signed for', () => {
  show(loaded([transaction(1, { feeLovelace: '171573' })]));
  expect(screen.getByText('₳ 0.171573')).toBeVisible();
});

test.each(['different hash', 'extra arguments'])(
  'withholds the copy command for %s',
  (reason) => {
    const tx = transaction(1);
    tx.commands.sign =
      reason === 'different hash'
        ? transaction(2).commands.sign
        : `${tx.commands.sign} --unexpected`;
    show(loaded([tx]));
    expect(screen.queryByText(tx.commands.sign)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Copy command' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(tx.txHash)).toBeVisible();
  },
);

test('shows the signed intent and the tools to recompute the hash', () => {
  const tx = transaction(1);
  show(loaded([tx]));
  expect(screen.getByText(tx.txHash)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Proposal 1' })).toBeVisible();
  expect(screen.getByText(/· Yes/)).toBeVisible();
  expect(screen.getByText(tx.commands.txid)).toBeVisible();
  expect(screen.getByText(tx.commands.sign)).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Download transaction file' }),
  ).toHaveAttribute('download', tx.file.name);
  expect(
    screen.queryByRole('button', { name: 'Sign with your browser wallet' }),
  ).not.toBeInTheDocument();
});

test('gates one batch send on all verifications; shows sending and sent', async () => {
  const first = transaction(1);
  const second = transaction(2);
  let finish!: () => void;
  const send = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const actions = show(loaded([first, second]), { send });
  const button = screen.getByRole('button', {
    name: 'Send signed transactions',
  });
  expect(button).toBeDisabled();
  paste(0);
  await screen.findByText('1 of 2 transactions signed');
  expect(actions.verify).toHaveBeenCalledWith('one', first.txHash, {
    method: 'cardano-signer',
    signature,
    publicKey,
  });
  expect(button).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
  paste(1);
  await screen.findByText('2 of 2 transactions signed');
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(send).toHaveBeenCalledExactlyOnceWith('one');
  expect(
    screen.getByRole('button', { name: 'Sending your transactions…' }),
  ).toHaveAttribute('aria-busy', 'true');
  expect(
    screen.getByText('This can take a minute or two. Keep this page open.'),
  ).toBeVisible();
  await act(async () => finish());
  expect(screen.getByText('Your transactions were sent.')).toBeVisible();
});

test('shows the hash and commands as plain text inside the page landmark', () => {
  const tx = transaction(1);
  show(loaded([tx]));
  expect(screen.queryByRole('main')).not.toBeInTheDocument();
  for (const value of [tx.txHash, tx.commands.txid]) {
    const code = screen.getByText(value);
    expect(code).not.toHaveAttribute('aria-label');
    expect(code).not.toHaveAttribute('tabindex');
  }
});

test.each([
  ['checking a signature', (tx: SigningTransaction) => [tx], 'verify'],
  [
    'sending',
    (tx: SigningTransaction) => [{ ...tx, state: 'ready' as const }],
    'send',
  ],
] as const)(
  'refuses %s once the batch expires before the next tick',
  async (_, batch, action) => {
    vi.useFakeTimers();
    const tx = transaction(1, {
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    const actions = show(loaded(batch(tx)));
    vi.setSystemTime(Date.now() + 120_000);
    if (action === 'verify') paste(0);
    else
      fireEvent.click(
        screen.getByRole('button', { name: 'Send signed transactions' }),
      );
    await act(async () => {});
    expect(actions[action]).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'These transactions expired',
    );
  },
);

test.each([
  ['an empty', 0],
  ['an oversized', 4097],
])('refuses %s witness file without calling the verifier', async (_, size) => {
  const actions = show(loaded([transaction(1)]));
  fireEvent.click(screen.getByText('Other ways to sign'));
  const file = new File(['x'.repeat(size)], 'vote.witness');
  fireEvent.change(screen.getByLabelText('Witness file'), {
    target: { files: [file] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check witness' }));
  expect(await screen.findByText(/witness could not be read/)).toBeVisible();
  expect(actions.verify).not.toHaveBeenCalled();
});

test('a wrong key leaves the transaction unsigned', async () => {
  const send = vi.fn();
  show(loaded([transaction(1)]), {
    verify: vi.fn().mockRejectedValue(new Error('signed_with_another_key')),
    send,
  });
  paste(0);
  expect(await screen.findByText(/uses a different key/)).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Send signed transactions' }),
  ).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});

test('checks a witness upload and only offers the wallet when supplied', async () => {
  const tx = transaction(1);
  const actions = show(loaded([tx]));
  fireEvent.click(screen.getByText('Other ways to sign'));
  expect(
    screen.queryByRole('button', { name: 'Sign with your browser wallet' }),
  ).not.toBeInTheDocument();
  const file = new File(['abcd'], 'vote.witness');
  Object.defineProperty(file, 'text', { value: async () => 'abcd' });
  fireEvent.change(screen.getByLabelText('Witness file'), {
    target: { files: [file] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check witness' }));
  await screen.findByText('1 of 1 transaction signed');
  expect(actions.verify).toHaveBeenCalledWith('one', tx.txHash, {
    method: 'cardano-cli',
    witness: 'abcd',
  });
});

test('wallet proof cannot bypass the verifier', async () => {
  const tx = transaction(1);
  const signWithWallet = vi.fn().mockResolvedValue('abcd');
  const verify = vi
    .fn()
    .mockRejectedValue(new Error('signed_with_another_key'));
  show(loaded([tx]), { signWithWallet, verify });
  fireEvent.click(screen.getByText('Other ways to sign'));
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign with your browser wallet' }),
  );
  expect(await screen.findByText(/uses a different key/)).toBeVisible();
  expect(signWithWallet).toHaveBeenCalledWith(tx);
  expect(verify).toHaveBeenCalledWith('one', tx.txHash, {
    method: 'wallet',
    witness: 'abcd',
  });
});

test('uses kept signatures on reopen', () => {
  show(loaded([transaction(1, { state: 'ready' }), transaction(2)], true));
  expect(
    screen.getByText('Continue signing where you left off.'),
  ).toBeVisible();
  expect(screen.getByText('1 of 2 transactions signed')).toBeVisible();
  expect(screen.getAllByLabelText('Paste signature JSON')).toHaveLength(1);
});

test.each([
  ['little time', 10 * 60_000, 'Little time left', false],
  ['expired', -1000, 'These transactions expired', true],
])(
  'shows %s without allowing an expired batch to send',
  (_, offset, message, disabled) => {
    show(
      loaded([
        transaction(1, {
          state: 'ready',
          expiresAt: new Date(Date.now() + offset).toISOString(),
        }),
      ]),
    );
    expect(screen.getByText(message)).toBeVisible();
    const button = screen.getByRole('button', {
      name: 'Send signed transactions',
    });
    if (disabled) expect(button).toBeDisabled();
    else expect(button).toBeEnabled();
  },
);

test.each([
  ['submitted', 'Your transactions were sent.'],
  ['confirmed', 'All transactions are on chain.'],
] as const)('shows server state %s', (state, message) => {
  show(loaded([transaction(1, { state })]));
  expect(screen.getByText(message)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Send signed transactions' }),
  ).not.toBeInTheDocument();
});

test.each([
  ['loading', 'Loading the transactions…'],
  ['locked', 'Open in another tab'],
] as const)('shows %s with no signing controls', (state, message) => {
  show({ state });
  expect(screen.getByText(message)).toBeVisible();
  expect(
    screen.queryByLabelText('Paste signature JSON'),
  ).not.toBeInTheDocument();
});

test('does not claim a failure when the outcome is unknown', async () => {
  const send = vi.fn().mockRejectedValue(new Error('send_unknown'));
  show(loaded([transaction(1, { state: 'ready' })]), { send });
  fireEvent.click(
    screen.getByRole('button', { name: 'Send signed transactions' }),
  );
  expect(
    await screen.findByText(/could not confirm whether your transactions/),
  ).toBeVisible();
  expect(
    screen.queryByText(/Could not send all the transactions/),
  ).not.toBeInTheDocument();
});

test('offers to retry a load failure', () => {
  const retry = vi.fn();
  show({ state: 'failed', retry });
  expect(screen.getByText('Could not load the transactions')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});

test('requires the payment wallet after the role signature and verifies it without sending', async () => {
  const tx = transaction(1, { state: 'awaiting_wallet', walletRequired: true });
  const signPayment = vi.fn().mockResolvedValue('ab');
  const actions = show(loaded([tx]), { signPayment });
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign the payment with your wallet' }),
    );
  });
  expect(signPayment).toHaveBeenCalledWith(tx);
  expect(actions.verify).toHaveBeenCalledWith('one', tx.txHash, {
    method: 'payment-wallet',
    witness: 'ab',
  });
  expect(
    screen.getByRole('button', { name: 'Send signed transactions' }),
  ).toBeDisabled();
  expect(actions.send).not.toHaveBeenCalled();
});

test('checks a separate offline payment proof without sending', async () => {
  const tx = transaction(1, {
    state: 'awaiting_wallet',
    walletRequired: true,
    offlinePaymentAvailable: true,
  });
  const actions = show(loaded([tx]), { preferOfflinePayment: true });
  const proof = { signature: '23'.repeat(64), publicKey: 'ab'.repeat(32) };
  fireEvent.input(
    screen.getByRole('textbox', { name: 'Paste payment signature JSON' }),
    {
      target: { value: JSON.stringify(proof) },
    },
  );
  await act(async () =>
    fireEvent.click(
      screen.getByRole('button', { name: 'Check payment signature' }),
    ),
  );
  expect(actions.verify).toHaveBeenCalledWith('one', tx.txHash, {
    method: 'payment-cardano-signer',
    ...proof,
  });
  expect(actions.send).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Connect a wallet' }),
  ).not.toBeInTheDocument();
});

test('offers a wallet connection when the role signature is present but no payment wallet is connected', () => {
  const connectPaymentWallet = vi.fn();
  show(
    loaded([
      transaction(1, { state: 'awaiting_wallet', walletRequired: true }),
    ]),
    { connectPaymentWallet },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Connect a wallet' }));
  expect(connectPaymentWallet).toHaveBeenCalledOnce();
  expect(
    screen.getByRole('button', { name: 'Send signed transactions' }),
  ).toBeDisabled();
});

test.each(['submitted', 'confirmed', 'pending'] as const)(
  'resumes a reopened batch with a %s member without signing or sending it again',
  async (state) => {
    const actions = show(
      loaded(
        [transaction(1, { state }), transaction(2, { state: 'ready' })],
        true,
      ),
    );
    const send = screen.getByRole('button', {
      name: 'Send signed transactions',
    });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    await act(async () => {});
    expect(actions.send).toHaveBeenCalledExactlyOnceWith('one');
    expect(actions.verify).not.toHaveBeenCalled();
  },
);

test('rechecks expiry after reading an uploaded witness', async () => {
  const tx = transaction(1);
  const actions = show(loaded([tx]));
  let finish!: (value: string) => void;
  const file = new File(['abcd'], 'vote.witness');
  Object.defineProperty(file, 'text', {
    value: () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  });
  fireEvent.click(screen.getByText('Other ways to sign'));
  fireEvent.change(screen.getByLabelText('Witness file'), {
    target: { files: [file] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check witness' }));
  const now = vi
    .spyOn(Date, 'now')
    .mockReturnValue(Date.parse(tx.expiresAt) + 1);
  try {
    await act(async () => finish('abcd'));
    expect(actions.verify).not.toHaveBeenCalled();
    expect(
      screen.getAllByText('These transactions expired').length,
    ).toBeGreaterThan(0);
  } finally {
    now.mockRestore();
  }
});

test('opens one transaction at a time and moves to the next once its signature is verified', async () => {
  const first = transaction(1);
  const second = transaction(2);
  show(loaded([first, second]));
  const step = (n: number) =>
    screen.getByRole('button', { name: new RegExp(`^Transaction ${n} of 2`) });
  expect(step(1)).toHaveAttribute('aria-expanded', 'true');
  expect(step(2)).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getAllByLabelText('Paste signature JSON')).toHaveLength(1);
  expect(screen.queryByText(second.txHash)).not.toBeInTheDocument();
  paste(0);
  await screen.findByText('1 of 2 transactions signed');
  await vi.waitFor(() => expect(step(2)).toHaveFocus());
  expect(step(2)).toHaveAttribute('aria-expanded', 'true');
  expect(step(1)).toHaveTextContent('Signature verified');
  expect(screen.getByText(second.txHash)).toBeInTheDocument();
  fireEvent.click(step(1));
  expect(step(1)).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText(first.txHash)).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Send signed transactions' }),
  ).toBeDisabled();
});

test('marks a rejected transaction as a problem, not as done, under a level-two heading', () => {
  show(loaded([transaction(1, { state: 'rejected' }), transaction(2)]));
  const first = screen.getByRole('heading', {
    level: 2,
    name: /^Transaction 1 of 2/,
  });
  expect(first).toHaveTextContent('Rejected');
  expect(first.querySelector('[data-step-state]')).toHaveAttribute(
    'data-step-state',
    'problem',
  );
  const second = screen.getByRole('heading', {
    level: 2,
    name: /^Transaction 2 of 2/,
  });
  expect(second.querySelector('[data-step-state]')).toHaveAttribute(
    'data-step-state',
    'current',
  );
});
