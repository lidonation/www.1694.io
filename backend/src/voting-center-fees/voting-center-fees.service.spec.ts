import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import type { Request } from 'express';
import { beforeEach, expect, it, vi } from 'vitest';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { VotingCenterFeesService } from './voting-center-fees.service';

const platform = C.PrivateKey.generate_ed25519();
const drep = C.PrivateKey.generate_ed25519();
const wallet = C.PrivateKey.generate_ed25519();
const address = (key: C.PrivateKey) =>
  C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(key.to_public().hash()),
  ).to_address();
const platformAddress = address(platform).to_bech32();
const walletAddress = address(wallet).to_bech32();
const txHash = 'ab'.repeat(32);
const scope = {} as Request;
const requireSession = vi.fn();
const sessions = {
  require: requireSession,
  requireFeeSettlement: requireSession,
};
const chain = {
  getLatestBlock: vi.fn().mockResolvedValue({ slot: 1200 }),
  getEpochParameters: vi.fn().mockResolvedValue({
    min_fee_a: 44,
    min_fee_b: 155381,
    key_deposit: '2000000',
    pool_deposit: '500000000',
    coins_per_utxo_size: '4310',
    max_val_size: 5000,
    max_tx_size: 16384,
  }),
  getAddressUtxos: vi.fn(),
  submitTransaction: vi.fn(),
  getTransaction: vi.fn(),
};
const store = {
  quota: vi.fn(),
  reserved: vi.fn(),
  save: vi.fn(),
  find: vi.fn(),
  beginSubmission: vi.fn(),
  advance: vi.fn(),
  confirm: vi.fn(),
  release: vi.fn(),
  expire: vi.fn(),
};
const service = new VotingCenterFeesService(
  sessions as never,
  { configuredNetworkId: () => 0 } as never,
  chain as never,
  store as never,
  { get: () => platform.to_bech32() } as never,
);
const metadata = C.GeneralTransactionMetadata.new();
metadata.insert(
  C.BigNum.from_str('17'),
  C.TransactionMetadatum.new_text('fixture'),
);
const intent = { role: 'drep' as const, metadata };

beforeEach(() => {
  vi.clearAllMocks();
  sessions.require.mockResolvedValue({
    role: 'drep',
    credential: C.DRep.new_key_hash(drep.to_public().hash()).to_bech32(true),
  });
  chain.getAddressUtxos.mockImplementation((requested: string) =>
    Promise.resolve(
      requested === platformAddress
        ? [
            {
              address: platformAddress,
              tx_hash: txHash,
              output_index: 0,
              amount: [{ unit: 'lovelace', quantity: '5000000' }],
            },
          ]
        : [],
    ),
  );
  store.quota.mockResolvedValue(0);
  store.reserved.mockResolvedValue(new Set<string>());
  store.beginSubmission.mockResolvedValue('started');
});

it('builds a second sponsored body that can be submitted without the first', async () => {
  const hashes = [txHash, 'bc'.repeat(32)];
  chain.getAddressUtxos.mockResolvedValueOnce(
    hashes.map((hash) => ({
      address: platformAddress,
      tx_hash: hash,
      output_index: 0,
      amount: [{ unit: 'lovelace', quantity: '5000000' }],
    })),
  );
  const builder = await service.prepareBuild(
    scope,
    'drep',
    { mode: 'sponsored' },
    true,
  );
  const first = builder.measure(intent);
  const second = builder.measure(intent, {
    excluded: new Set(first.feeInputs),
  });
  expect(first.feeInputs).toEqual([`${hashes[0]}#0`]);
  expect(second.feeInputs).toEqual([`${hashes[1]}#0`]);
  const draft = await builder.save(second);
  const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
  expect(tx.body().inputs().len()).toBe(1);
  expect(tx.body().inputs().get(0).transaction_id().to_hex()).toBe(hashes[1]);
  tx.sign_and_add_vkey_signature(drep);
  store.find.mockResolvedValue({
    unsigned_tx: draft.unsignedTx,
    mode: 'sponsored',
    state: 'draft',
    wallet_signers: [drep.to_public().hash().to_hex()],
    platform_key: platform.to_public().hash().to_hex(),
  });
  chain.submitTransaction.mockResolvedValueOnce(draft.txHash);
  await expect(
    service.submit(scope, {
      txHash: draft.txHash,
      walletCbor: tx.witness_set().to_hex(),
    }),
  ).resolves.toEqual({ txHash: draft.txHash, state: 'submitted' });
  expect(chain.submitTransaction).toHaveBeenCalledTimes(1);
});

it('rejects attempts without an eligible role before consulting quota or funding', async () => {
  sessions.require.mockRejectedValue(
    new HttpException({ code: 'not_delegated' }, 403),
  );
  await expect(
    service.build(scope, intent, { mode: 'sponsored' }),
  ).rejects.toMatchObject({ response: { code: 'not_delegated' } });
  expect(store.quota).not.toHaveBeenCalled();
  expect(chain.getAddressUtxos).not.toHaveBeenCalled();
  await expect(
    service.submit(scope, { txHash, walletCbor: 'abcd' }),
  ).rejects.toMatchObject({ response: { code: 'not_delegated' } });
  expect(store.find).not.toHaveBeenCalled();
});

it('rejects unverified wallet funding before a draft can be signed', async () => {
  const utxo = C.TransactionUnspentOutput.new(
    C.TransactionInput.new(C.TransactionHash.from_hex('ff'.repeat(32)), 0),
    C.TransactionOutput.new(
      address(wallet),
      C.Value.new(C.BigNum.from_str('5000000')),
    ),
  );
  await expect(
    service.build(scope, intent, {
      mode: 'sponsored',
      donationLovelace: '2000000',
      wallet: { changeAddress: walletAddress, utxos: [utxo.to_hex()] },
    }),
  ).rejects.toMatchObject({ response: { code: 'invalid_wallet_funding' } });
  expect(store.save).not.toHaveBeenCalled();
});

it('adds the platform witness only after validating the browser witness and reserving quota', async () => {
  const draft = await service.build(scope, intent, { mode: 'sponsored' });
  const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
  const row = {
    mode: 'sponsored',
    state: 'draft',
    unsigned_tx: draft.unsignedTx,
    wallet_signers: [drep.to_public().hash().to_hex()],
    platform_key: platform.to_public().hash().to_hex(),
  };
  store.find.mockResolvedValue(row);
  await expect(
    service.submit(scope, { txHash: draft.txHash, walletCbor: 'a0' }),
  ).rejects.toMatchObject({ response: { code: 'invalid_wallet_witness' } });
  expect(store.beginSubmission).not.toHaveBeenCalled();
  expect(chain.submitTransaction).not.toHaveBeenCalled();
  tx.sign_and_add_vkey_signature(drep);
  chain.submitTransaction.mockImplementation((cbor: string) => {
    expect(store.beginSubmission).toHaveBeenCalledOnce();
    const received = C.FixedTransaction.from_hex(cbor);
    expect(received.transaction_hash().to_hex()).toBe(draft.txHash);
    expect(received.witness_set().vkeys()?.len()).toBe(2);
    return Promise.resolve(draft.txHash);
  });
  await expect(
    service.submit(scope, {
      txHash: draft.txHash,
      walletCbor: tx.witness_set().to_hex(),
    }),
  ).resolves.toEqual({ txHash: draft.txHash, state: 'submitted' });
  expect(store.advance).toHaveBeenCalledWith(draft.txHash, 'submitted');
  store.find.mockResolvedValue({ ...row, state: 'submitted' });
  chain.getTransaction.mockResolvedValue({
    hash: draft.txHash,
    block: 'cd'.repeat(32),
    block_height: 12345,
    block_time: 1_700_000_000,
    fees: '190000',
  });
  await expect(service.status(scope, draft.txHash)).resolves.toEqual({
    txHash: draft.txHash,
    state: 'confirmed',
    block: { hash: 'cd'.repeat(32), height: 12345 },
  });
  expect(store.confirm).toHaveBeenCalledWith(draft.txHash, {
    at: new Date(1_700_000_000_000),
    feeLovelace: '190000',
  });
});

it('returns a draft to the user when the provider refuses before accepting it', async () => {
  const draft = await service.build(scope, intent, { mode: 'sponsored' });
  const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
  tx.sign_and_add_vkey_signature(drep);
  store.find.mockResolvedValue({
    mode: 'sponsored',
    state: 'draft',
    unsigned_tx: draft.unsignedTx,
    wallet_signers: [drep.to_public().hash().to_hex()],
    platform_key: platform.to_public().hash().to_hex(),
  });
  for (const refusal of [
    new ProviderDeferred('submit', 'budget', Date.now() + 60000),
    new ProviderDeferred('submit', 'throttle', Date.now() + 60000, 429),
    new HttpException('Cardano request rejected', 425),
  ]) {
    store.release.mockClear();
    chain.submitTransaction.mockRejectedValueOnce(refusal);
    await expect(
      service.submit(scope, {
        txHash: draft.txHash,
        walletCbor: tx.witness_set().to_hex(),
      }),
    ).rejects.toMatchObject({
      response: { code: 'submission_unavailable' },
      status: 503,
    });
    expect(store.release).toHaveBeenCalledWith(draft.txHash);
  }
  expect(store.advance).not.toHaveBeenCalled();
  chain.submitTransaction.mockRejectedValueOnce(
    new HttpException({ code: 'SUBMISSION_OUTCOME_UNKNOWN' }, 503),
  );
  store.release.mockClear();
  await expect(
    service.submit(scope, {
      txHash: draft.txHash,
      walletCbor: tx.witness_set().to_hex(),
    }),
  ).resolves.toEqual({ txHash: draft.txHash, state: 'pending' });
  expect(store.release).not.toHaveBeenCalled();
});

it('finds a wallet input beyond the first page of address UTxOs', async () => {
  const funded = C.TransactionUnspentOutput.new(
    C.TransactionInput.new(C.TransactionHash.from_hex('ee'.repeat(32)), 7),
    C.TransactionOutput.new(
      address(wallet),
      C.Value.new(C.BigNum.from_str('5000000')),
    ),
  );
  const entry = (hash: string, index: number, quantity: string) => ({
    address: walletAddress,
    tx_hash: hash,
    output_index: index,
    amount: [{ unit: 'lovelace', quantity }],
  });
  chain.getAddressUtxos.mockImplementation((requested: string, page = 1) =>
    Promise.resolve(
      requested === platformAddress
        ? [
            {
              address: platformAddress,
              tx_hash: txHash,
              output_index: 0,
              amount: [{ unit: 'lovelace', quantity: '5000000' }],
            },
          ]
        : page === 1
          ? Array.from({ length: 100 }, (_, i) =>
              entry('dd'.repeat(32), i, '1000000'),
            )
          : [entry('ee'.repeat(32), 7, '5000000')],
    ),
  );
  await expect(
    service.build(scope, intent, {
      mode: 'sponsored',
      donationLovelace: '2000000',
      wallet: { changeAddress: walletAddress, utxos: [funded.to_hex()] },
    }),
  ).resolves.toMatchObject({ mode: 'sponsored' });
  expect(chain.getAddressUtxos).toHaveBeenCalledWith(walletAddress, 2);
  expect(store.save).toHaveBeenCalledOnce();
});

it('separates indexed TTL expiry from network rejection or a missing provider response', async () => {
  store.find.mockResolvedValue({ state: 'submitted', expires_slot: '1500' });
  chain.getTransaction.mockRejectedValueOnce(
    new HttpException('unavailable', 503),
  );
  await expect(service.status(scope, txHash)).rejects.toMatchObject({
    status: 503,
  });
  chain.getTransaction.mockRejectedValueOnce(
    new HttpException('not found', 404),
  );
  chain.getLatestBlock.mockResolvedValueOnce({ slot: 1619 });
  await expect(service.status(scope, txHash)).resolves.toMatchObject({
    state: 'submitted',
  });
  expect(store.expire).not.toHaveBeenCalled();
  chain.getTransaction.mockRejectedValueOnce(
    new HttpException('not found', 404),
  );
  chain.getLatestBlock.mockResolvedValueOnce({ slot: 1621 });
  store.expire.mockResolvedValueOnce(true);
  await expect(service.status(scope, txHash)).resolves.toMatchObject({
    state: 'expired',
  });
  expect(store.expire).toHaveBeenCalledWith(txHash);
});
