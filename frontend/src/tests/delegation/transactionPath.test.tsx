import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { useTransactionHandler } from '@/hooks/useTransactionHandler';
import { addressHexToBech32 } from '@/lib/cardano/address';
import type { Protocol } from '@/models/wallet';
const m = vi.hoisted(() => ({
  build: vi.fn(async (_: any) => 'unsigned'),
  submit: vi.fn(async () => 'hash'),
  session: vi.fn(),
  read: vi.fn(),
}));
vi.mock('@/lib', () => ({
  getItemFromLocalStorage: () => ({ key_deposit: '2000000' }),
}));
vi.mock('@/lib/cardano/utxo', () => ({ isAdaOnlyUtxo: () => true }));
vi.mock('@/lib/cardano/transaction', () => ({
  buildGovernanceTransaction: m.build,
  estimateTtlSlot: () => 1,
  utxoFromCbor: () => ({}),
  utxoFromStandardized: () => ({}),
  summarizeUtxo: (utxo: any) => ({ utxo }),
  assembleSignedTransaction: () => 'signed',
  parseTransactionCbor: (x: string) => x,
  transactionId: (x: string) => (x === 'other' ? 'other-id' : 'same-id'),
  firstVkeyWitness: () => ({}),
}));
vi.mock('@/hooks/useVerifySignatures', () => ({
  useVerifySignatures: () => ({ verifySignatures: vi.fn() }),
}));
vi.mock('@/hooks/usePostSubmitTransaction', () => ({
  usePostSubmitTransaction: () => ({ mutateAsync: m.submit }),
}));
vi.mock('@/auth/authService', () => ({
  authService: { isConnected: () => true, getAccountInfo: m.session },
}));
vi.mock('@/services/requests/getAddressUtxos', () => ({
  getAddressUtxos: vi.fn(async () => [{}]),
}));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 1 }));
const hex = 'e1' + '12'.repeat(28);
const stake = addressHexToBech32(hex);
const review = {
  expectedStakeAddress: stake,
  protocolParams: { key_deposit: '3500000' } as Protocol,
  summary: null,
  autoSign: true,
};
beforeEach(() => {
  vi.clearAllMocks();
  m.session.mockResolvedValue({ stakeKeyBech32: stake });
});
async function setup(
  offline = false,
  profile = false,
  beforeSubmit?: (hash: string) => Promise<void>,
) {
  const wallet = {
    getUtxos: vi.fn(async () => ['raw']),
    getNetworkId: vi.fn(async () => 1),
    getRewardAddresses: vi.fn(async () => [hex]),
    signTx: vi.fn(async () => 'witness'),
    submitTx: vi.fn(async () => 'hash'),
  };
  const hook = renderHook(() =>
    useTransactionHandler({
      walletState: { usedAddress: 'addr', changeAddress: 'addr', balance: 10 },
      updateTxnModalState: vi.fn(),
    }),
  );
  let pending: Promise<any>;
  act(() => {
    pending = hook.result.current.handleTransaction(
      offline ? null : (wallet as any),
      profile ? 'submitMetadataTxn' : 'delegationTxn',
      { certBuilder: [] },
      {
        review: { ...review, beforeSubmit },
        ...(offline ? { deriveUtxosFrom: 'addr' } : {}),
      },
    );
    pending.catch(() => {});
  });
  await waitFor(() =>
    expect(hook.result.current.txnModalState.isPrepping).toBe(false),
  );
  await waitFor(() =>
    expect(hook.result.current.txnModalState.resolve).toBeTypeOf('function'),
  );
  return { wallet, hook, pending: pending! };
}
test('uses the reviewed protocol parameters, signs once, and submits through the existing path', async () => {
  const { wallet, hook, pending } = await setup();
  expect(m.build.mock.calls[0][0].protocol).toBe(review.protocolParams);
  await act(async () => {
    await Promise.all([
      hook.result.current.handleWalletSign(wallet as any),
      hook.result.current.handleWalletSign(wallet as any),
    ]);
  });
  expect(wallet.signTx).toHaveBeenCalledOnce();
  expect(wallet.submitTx).toHaveBeenCalledOnce();
  await expect(pending).resolves.toEqual({
    status: 'submitted',
    hash: 'same-id',
  });
});
test('an account mismatch refuses the signature before the wallet is asked', async () => {
  const { wallet, hook } = await setup();
  wallet.getRewardAddresses.mockResolvedValue(['e1' + '13'.repeat(28)]);
  await act(async () => {
    await expect(
      hook.result.current.handleWalletSign(wallet as any),
    ).rejects.toThrow('walletMismatch');
  });
  expect(wallet.signTx).not.toHaveBeenCalled();
  expect(wallet.submitTx).not.toHaveBeenCalled();
  act(() => hook.result.current.closeTxnModal());
});
test('Cancel during the signature prompt prevents subsequent submission', async () => {
  const { wallet, hook, pending } = await setup();
  let finish: (x: string) => void;
  wallet.signTx.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  let signing: Promise<any>;
  act(() => {
    signing = hook.result.current.handleWalletSign(wallet as any);
    signing.catch(() => {});
  });
  await waitFor(() => expect(wallet.signTx).toHaveBeenCalledOnce());
  act(() => hook.result.current.closeTxnModal());
  await act(async () => {
    finish!('witness');
    await expect(signing!).rejects.toThrow('cancelled');
  });
  expect(wallet.submitTx).not.toHaveBeenCalled();
  await expect(pending).rejects.toThrow('cancelled');
});
test.each([false, true])(
  'offline upload refuses a different transaction body (profile=%s)',
  async (profile) => {
    const { hook } = await setup(false, profile);
    const file = {
      text: async () => JSON.stringify({ cborHex: 'other' }),
    } as File;
    await act(async () => {
      await expect(
        hook.result.current.handleSubmitSignedTxFile(file, null),
      ).rejects.toThrow('signedTransactionMismatch');
    });
    expect(m.submit).not.toHaveBeenCalled();
    act(() => hook.result.current.closeTxnModal());
  },
);
test('a cancelled preparation cannot close a newer transaction', async () => {
  let finish!: (value: string) => void;
  m.build.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const wallet = { getUtxos: vi.fn(async () => ['raw']) };
  const hook = renderHook(() =>
    useTransactionHandler({
      walletState: { usedAddress: 'addr', changeAddress: 'addr', balance: 10 },
      updateTxnModalState: vi.fn(),
    }),
  );
  let first!: Promise<any>;
  let second!: Promise<any>;
  act(() => {
    first = hook.result.current.handleTransaction(
      wallet as any,
      'delegationTxn',
      { certBuilder: [] },
      { review },
    );
    first.catch(() => {});
  });
  await waitFor(() => expect(m.build).toHaveBeenCalledOnce());
  act(() => hook.result.current.closeTxnModal());
  act(() => {
    second = hook.result.current.handleTransaction(
      wallet as any,
      'delegationTxn',
      { certBuilder: [] },
      { review },
    );
    second.catch(() => {});
  });
  await waitFor(() =>
    expect(hook.result.current.txnModalState.resolve).toBeTypeOf('function'),
  );
  const resolve = hook.result.current.txnModalState.resolve;
  await act(async () => {
    finish('old transaction');
    await expect(first).rejects.toThrow('cancelled');
  });
  expect(hook.result.current.txnModalState.isOpen).toBe(true);
  expect(hook.result.current.txnModalState.resolve).toBe(resolve);
  act(() => hook.result.current.closeTxnModal());
  await expect(second).rejects.toThrow('cancelled');
});
test('a valid offline transaction submits once through the existing backend path', async () => {
  const { hook, pending } = await setup(true);
  const file = {
    text: async () => JSON.stringify({ cborHex: 'signed' }),
  } as File;
  await act(async () => {
    await Promise.all([
      hook.result.current.handleSubmitSignedTxFile(file, null),
      hook.result.current.handleSubmitSignedTxFile(file, null),
    ]);
  });
  expect(m.submit).toHaveBeenCalledOnce();
  await expect(pending).resolves.toEqual({
    status: 'submitted',
    hash: 'same-id',
  });
});
test('a session changed while the wallet prompt is open prevents submission', async () => {
  const { wallet, hook } = await setup();
  wallet.signTx.mockImplementation(async () => {
    m.session.mockResolvedValue({ stakeKeyBech32: 'other' });
    return 'witness';
  });
  await act(async () => {
    await expect(
      hook.result.current.handleWalletSign(wallet as any),
    ).rejects.toThrow('sessionChanged');
  });
  expect(wallet.submitTx).not.toHaveBeenCalled();
  act(() => hook.result.current.closeTxnModal());
});
test('a transaction that expires while the wallet prompt is open is never submitted', async () => {
  const { wallet, hook } = await setup();
  const expiresAt = hook.result.current.txnModalState.expiresAt!;
  wallet.signTx.mockImplementation(async () => {
    vi.spyOn(Date, 'now').mockReturnValue(expiresAt + 1);
    return 'witness';
  });
  await act(async () => {
    await expect(
      hook.result.current.handleWalletSign(wallet as any),
    ).rejects.toThrow('transactionExpired');
  });
  vi.restoreAllMocks();
  expect(wallet.submitTx).not.toHaveBeenCalled();
  act(() => hook.result.current.closeTxnModal());
});
test('wallet refusal returns a typed decline and never submits', async () => {
  const { wallet, hook, pending } = await setup();
  wallet.signTx.mockRejectedValue({ code: 2, info: 'Declined by user' });
  await act(async () => {
    await hook.result.current.handleWalletSign(wallet as any);
  });
  await expect(pending).resolves.toEqual({ status: 'declined' });
  expect(wallet.submitTx).not.toHaveBeenCalled();
});
test.each([1, 2])(
  'network send error code %s preserves its reason in the typed result',
  async (code) => {
    const { wallet, hook, pending } = await setup();
    wallet.submitTx.mockRejectedValue({ code, info: 'Not enough ada' });
    await act(async () => {
      await hook.result.current.handleWalletSign(wallet as any);
    });
    await expect(pending).resolves.toEqual({
      status: 'rejected',
      reason: 'Not enough ada',
    });
  },
);
test.each([-1, -3, -4])(
  'wallet API error %s from submitTx reports that nothing was sent',
  async (code) => {
    const { wallet, hook, pending } = await setup();
    wallet.submitTx.mockRejectedValue({ code, info: 'Account changed' });
    await act(async () => {
      await hook.result.current.handleWalletSign(wallet as any);
    });
    await expect(pending).resolves.toEqual({
      status: 'failed',
      reason: 'Account changed',
    });
  },
);
test('an uncertain submission response polls the same transaction instead of inviting a duplicate', async () => {
  const { wallet, hook, pending } = await setup();
  wallet.submitTx.mockRejectedValue(new Error('Connection lost'));
  await act(async () => {
    await hook.result.current.handleWalletSign(wallet as any);
  });
  await expect(pending).resolves.toEqual({
    status: 'submitted',
    hash: 'same-id',
  });
});
test('submission cannot be cancelled or replaced after the signed body was sent', async () => {
  const { wallet, hook, pending } = await setup();
  let finish!: (hash: string) => void;
  wallet.submitTx.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  let sending!: Promise<unknown>;
  act(() => {
    sending = hook.result.current.handleWalletSign(wallet as any);
  });
  await waitFor(() => expect(wallet.submitTx).toHaveBeenCalledOnce());
  act(() => hook.result.current.closeTxnModal());
  expect(hook.result.current.txnModalState.isOpen).toBe(true);
  await act(async () => {
    await expect(
      hook.result.current.handleTransaction(
        wallet as any,
        'delegationTxn',
        { certBuilder: [] },
        { review },
      ),
    ).rejects.toThrow('transactionInProgress');
  });
  await act(async () => {
    finish('hash');
    await sending;
  });
  await expect(pending).resolves.toEqual({
    status: 'submitted',
    hash: 'same-id',
  });
});
test('a signing failure is not mislabelled as a user decline or submitted to the network', async () => {
  const { wallet, hook, pending } = await setup();
  wallet.signTx.mockRejectedValue({ code: 1, info: 'Proof generation failed' });
  await act(async () => {
    await hook.result.current.handleWalletSign(wallet as any);
  });
  await expect(pending).resolves.toEqual({
    status: 'failed',
    reason: 'Proof generation failed',
  });
  expect(wallet.submitTx).not.toHaveBeenCalled();
});
test('an offline network rejection returns the backend reason without changing body guards', async () => {
  const { hook, pending } = await setup(true);
  m.submit.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 400, data: { message: 'Invalid witness' } },
  });
  const file = {
    text: async () => JSON.stringify({ cborHex: 'signed' }),
  } as File;
  await act(async () => {
    await hook.result.current.handleSubmitSignedTxFile(file, null);
  });
  await expect(pending).resolves.toEqual({
    status: 'rejected',
    reason: 'Invalid witness',
  });
});

test.each([false, true])(
  'profile signs through shared guards and awaits receipt persistence before send (offline=%s)',
  async (offline) => {
    let saved = false;
    const beforeSubmit = vi.fn(async (hash: string) => {
      expect(hash).toBe('same-id');
      saved = true;
    });
    const { wallet, hook, pending } = await setup(offline, true, beforeSubmit);
    const send = async () => {
      expect(saved).toBe(true);
      return 'hash';
    };
    wallet.submitTx.mockImplementation(send);
    m.submit.mockImplementationOnce(send);
    await act(async () => {
      if (offline)
        await hook.result.current.handleSubmitSignedTxFile(
          { text: async () => JSON.stringify({ cborHex: 'signed' }) } as File,
          null,
        );
      else await hook.result.current.handleWalletSign(wallet as any);
    });
    expect(beforeSubmit).toHaveBeenCalledOnce();
    await expect(pending).resolves.toEqual({
      status: 'submitted',
      hash: 'same-id',
    });
  },
);
test('profile persistence failure sends nothing; wallet decline resolves without a hash', async () => {
  const a = await setup(false, true, async () => {
    throw Error('storage');
  });
  await act(async () => {
    await expect(
      a.hook.result.current.handleWalletSign(a.wallet as any),
    ).rejects.toThrow('storage');
  });
  expect(a.wallet.submitTx).not.toHaveBeenCalled();
  expect(a.hook.result.current.txnModalState.isSubmitting).toBe(false);
  act(() => a.hook.result.current.closeTxnModal());
  const b = await setup(false, true);
  b.wallet.signTx.mockRejectedValue({ code: 2, info: 'secret' });
  await act(async () => {
    await b.hook.result.current.handleWalletSign(b.wallet as any);
  });
  await expect(b.pending).resolves.toEqual({ status: 'declined' });
  expect(b.wallet.submitTx).not.toHaveBeenCalled();
});

test('profile preflight cannot send after the account changes during an awaited callback', async () => {
  const { wallet, hook } = await setup(false, true, async () => {
    m.session.mockResolvedValue({ stakeKeyBech32: 'changed' });
  });
  await act(async () => {
    await expect(
      hook.result.current.handleWalletSign(wallet as any),
    ).rejects.toThrow('sessionChanged');
  });
  expect(wallet.submitTx).not.toHaveBeenCalled();
  act(() => hook.result.current.closeTxnModal());
});
