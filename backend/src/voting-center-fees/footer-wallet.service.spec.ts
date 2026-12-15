import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { CardanoSignerService } from '../auth/cardano-signer.service';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { FooterWalletService } from './footer-wallet.service';

const hash = 'a'.repeat(64);
const second = 'b'.repeat(64);
const rolledBack = 'c'.repeat(64);
const invalid = 'd'.repeat(64);
const block = 'e'.repeat(64);

function fixture(network: 'preview' | 'mainnet', verified = true) {
  const key = C.PrivateKey.generate_ed25519();
  const networkId = network === 'mainnet' ? 1 : 0;
  const address = C.EnterpriseAddress.new(
    networkId,
    C.Credential.from_keyhash(key.to_public().hash()),
  )
    .to_address()
    .to_bech32();
  const config = new ConfigService({
    CARDANO_NETWORK: network,
    VOTING_CENTER_PLATFORM_PAYMENT_KEY: key.to_bech32(),
    VOTING_CENTER_VERIFIED_DONATION_DESTINATION: verified
      ? `${network}:${address}`
      : `mainnet:${address}`,
  });
  const signer = { configuredNetworkId: () => networkId };
  const chain = {
    getAddressDetails: vi.fn().mockResolvedValue({
      address,
      amount: [
        { unit: 'lovelace', quantity: '900719925474099300001' },
        { unit: 'token', quantity: '11' },
      ],
    }),
    getTransaction: vi.fn().mockImplementation((id: string) => {
      if (id === rolledBack)
        return Promise.reject(new HttpException('not found', 404));
      return Promise.resolve({
        hash: id,
        block,
        valid_contract: id !== invalid,
        fees: id === hash ? '12' : undefined,
      });
    }),
  };
  const query = vi
    .fn()
    .mockResolvedValue(
      [hash, hash, second, rolledBack, invalid].map((tx_hash) => ({ tx_hash })),
    );
  const service = new FooterWalletService(
    config,
    signer as CardanoSignerService,
    chain as unknown as BlockfrostService,
    { query } as unknown as DataSource,
  );
  return { service, chain, address, query, secret: key.to_bech32() };
}

afterEach(() => vi.useRealTimers());

async function settle() {
  await vi.advanceTimersByTimeAsync(0);
}

test('publishes the full balance and verified address only for the active network', async () => {
  vi.useFakeTimers();
  const { service, chain, address, secret } = fixture('mainnet');
  expect(() => service.read('preview')).toThrow();
  expect(service.read('mainnet').balance).toEqual({ state: 'loading' });
  service.read('mainnet', true);
  await settle();
  const snapshot = service.read('mainnet');
  expect(snapshot).toMatchObject({
    network: 'mainnet',
    address,
    balance: { state: 'available', value: '900719925474099300001' },
  });
  expect(JSON.stringify(snapshot)).not.toContain(secret);
  expect(Object.keys(snapshot).sort()).toEqual([
    'address',
    'balance',
    'network',
    'sponsorship',
  ]);
  expect(chain.getAddressDetails).toHaveBeenCalledExactlyOnceWith(address);
});

test('manual refresh respects the short cooldown without forcing a history scan', async () => {
  vi.useFakeTimers();
  const { service, chain, query } = fixture('preview');
  service.read('preview');
  await settle();
  service.read('preview', true);
  expect(chain.getAddressDetails).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(10_000);
  expect(service.read('preview', true).balance).toMatchObject({
    checking: true,
  });
  await settle();
  expect(chain.getAddressDetails).toHaveBeenCalledTimes(2);
  expect(query).toHaveBeenCalledTimes(1);
});

test('rejects a final history batch that finishes past the deadline', async () => {
  vi.useFakeTimers();
  const { service, chain, query } = fixture('preview');
  query.mockResolvedValue([{ tx_hash: hash }]);
  chain.getTransaction.mockImplementationOnce(() => {
    vi.setSystemTime(Date.now() + 301_000);
    return Promise.resolve({ hash, block, valid_contract: true, fees: '1' });
  });
  service.read('preview');
  await settle();
  expect(service.read('preview').sponsorship).toEqual({ state: 'unavailable' });
});

test('distinguishes confirmed zero, stale last-good balance and unavailable', async () => {
  vi.useFakeTimers();
  const { service, chain, address } = fixture('preview', false);
  chain.getAddressDetails.mockResolvedValueOnce({
    address,
    amount: [{ unit: 'lovelace', quantity: '0' }],
  });
  service.read('preview');
  await settle();
  expect(service.read('preview')).toMatchObject({
    address: null,
    balance: { state: 'available', value: '0' },
  });
  vi.advanceTimersByTime(60_000);
  chain.getAddressDetails.mockRejectedValue(new Error('offline'));
  service.read('preview', true);
  await settle();
  expect(service.read('preview').balance).toMatchObject({
    state: 'stale',
    value: '0',
  });
  const failed = fixture('preview');
  failed.chain.getAddressDetails.mockRejectedValue(new Error('offline'));
  failed.service.read('preview');
  await settle();
  expect(failed.service.read('preview').balance).toEqual({
    state: 'unavailable',
  });
});

test('counts distinct active-chain sponsorships but does not publish an incomplete fee total', async () => {
  vi.useFakeTimers();
  const { service, chain, query } = fixture('preview');
  service.read('preview');
  await settle();
  expect(query.mock.calls[0][0]).toMatch(
    /SELECT DISTINCT tx_hash[\s\S]*mode = 'sponsored' AND state = 'confirmed'/,
  );
  expect(chain.getTransaction).toHaveBeenCalledTimes(4);
  expect(service.read('preview').sponsorship).toMatchObject({
    state: 'available',
    value: { transactions: '2', feesLovelace: null },
  });
});

test('sums complete confirmed fees exactly; an empty history is a real zero', async () => {
  vi.useFakeTimers();
  const { service, chain, query } = fixture('preview');
  chain.getTransaction.mockImplementation((id: string) =>
    Promise.resolve({
      hash: id,
      block,
      valid_contract: true,
      fees: '9007199254740993',
    }),
  );
  query.mockResolvedValue([{ tx_hash: hash }, { tx_hash: second }]);
  service.read('preview');
  await settle();
  expect(service.read('preview').sponsorship).toMatchObject({
    value: { transactions: '2', feesLovelace: '18014398509481986' },
  });
  const empty = fixture('mainnet');
  empty.query.mockResolvedValue([]);
  empty.service.read('mainnet');
  await settle();
  expect(empty.service.read('mainnet').sponsorship).toMatchObject({
    value: { transactions: '0', feesLovelace: '0' },
  });
});
