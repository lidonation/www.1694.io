import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import * as cbor from 'cbor';
import {
  Address,
  Credential,
  PrivateKey,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import signerFixture from '../../test/fixtures/cardano-signer-1.35.0.json';
import { CardanoSignerService } from './cardano-signer.service';

const key = PrivateKey.from_normal_bytes(Buffer.alloc(32, 7));
const otherKey = PrivateKey.from_normal_bytes(Buffer.alloc(32, 8));
const addressFor = (network = 0, signer = key) =>
  RewardAddress.new(
    network,
    Credential.from_keyhash(signer.to_public().hash()),
  ).to_address();
const address = addressFor().to_bech32();
async function signed(
  dataHex: string,
  signer = key,
  protectedAddress: Address = addressFor(),
) {
  const headers = await cbor.encodeAsync(
    new Map<number | string, unknown>([
      [1, -8],
      ['address', Buffer.from(protectedAddress.to_bytes())],
    ]),
  );
  const payload = Buffer.from(dataHex, 'hex');
  const signedBytes = await cbor.encodeAsync([
    'Signature1',
    headers,
    Buffer.alloc(0),
    payload,
  ]);
  return {
    signature: (
      await cbor.encodeAsync([
        headers,
        new Map([['hashed', false]]),
        payload,
        Buffer.from(signer.sign(signedBytes).to_bytes()),
      ])
    ).toString('hex'),
    signatureKey: (
      await cbor.encodeAsync(
        new Map<number, unknown>([
          [1, 1],
          [3, -8],
          [-1, 6],
          [-2, Buffer.from(signer.to_public().as_bytes())],
        ]),
      )
    ).toString('hex'),
  };
}
let now = 1000;
const values = new Map<string, { value: string; expires: number }>();
const redis = {
  defineCommand: vi.fn(),
  get: vi.fn((id: string) => {
    const item = values.get(id);
    return Promise.resolve(item && item.expires > now ? item.value : null);
  }),
  runCommand: vi.fn((name: string, args: string[]) => {
    const live = (key: string) => {
      const entry = values.get(key);
      return entry && entry.expires > now ? entry.value : null;
    };
    if (name === 'authChallengeIssue') {
      const [issuedKey, prefix, newId, json, window, ttl] = args;
      const current = live(issuedKey);
      const existing = current && live(prefix + current);
      if (existing) return Promise.resolve(existing);
      values.set(issuedKey, { value: newId, expires: now + +window * 1000 });
      values.set(prefix + newId, { value: json, expires: now + +ttl * 1000 });
      return Promise.resolve(json);
    }
    const [id, expected] = args;
    const item = values.get(id);
    if (!item || item.expires <= now || item.value !== expected)
      return Promise.resolve(0);
    values.delete(id);
    return Promise.resolve(1);
  }),
};
const service = () =>
  new CardanoSignerService(
    {
      getBackend: () => ({ client: Promise.resolve(redis) }),
    } as unknown as Queue,
    new ConfigService({
      AUTH_NETWORK_ID: '0',
      AUTH_LOGIN_DOMAIN: 'preview.1694.io',
    }),
  );
beforeEach(() => {
  values.clear();
  now = 1000;
  vi.clearAllMocks();
});

describe('CardanoSigner challenge protocol', () => {
  it('binds random data to the address, deployment, network and ten-minute expiry', async () => {
    const s = service();
    const first = await s.createChallenge({ stakeAddress: address });
    expect(first.networkId).toBe(0);
    expect(first.stakeAddress).toBe(address);
    const message = Buffer.from(first.dataHex, 'hex').toString();
    expect(message).toContain('preview.1694.io');
    expect(message).toContain(address);
    expect(message).toContain(first.challengeId);
    expect(message).toContain('Sign in');
  });
  it('hands repeat requests the live challenge instead of locking the address out', async () => {
    const s = service();
    const first = await s.createChallenge({ stakeAddress: address });
    const stranger = await service().createChallenge({ stakeAddress: address });
    expect(stranger).toEqual(first);
    await s.verifyAndConsume({
      stakeKey: address,
      challengeId: first.challengeId,
      ...(await signed(first.dataHex)),
    });
    const afterUse = await s.createChallenge({ stakeAddress: address });
    expect(afterUse.challengeId).not.toBe(first.challengeId);
    now += 10001;
    const afterWindow = await s.createChallenge({ stakeAddress: address });
    expect(afterWindow.challengeId).not.toBe(afterUse.challengeId);
  });
  it('accepts a real CIP-30 signature once, including concurrent submissions', async () => {
    const s = service();
    const challenge = await s.createChallenge({ stakeAddress: address });
    const input = {
      stakeKey: address,
      challengeId: challenge.challengeId,
      ...(await signed(challenge.dataHex)),
    };
    const results = await Promise.allSettled([
      s.verifyAndConsume(input),
      s.verifyAndConsume(input),
    ]);
    expect(results.filter((x) => x.status === 'fulfilled')).toEqual([
      { status: 'fulfilled', value: address },
    ]);
    await expect(s.verifyAndConsume(input)).rejects.toMatchObject({
      response: { code: 'challenge_expired' },
    });
  });
  it('verifies an actual CardanoSigner 1.35.0 JSON response', async () => {
    const s = service();
    const challenge = await s.createChallenge({
      stakeAddress: signerFixture.stakeAddress,
    });
    const entry = [...values.entries()].find(([id]) =>
      id.endsWith(challenge.challengeId),
    );
    expect(entry).toBeDefined();
    values.set(entry[0], {
      ...entry[1],
      value: JSON.stringify({ ...challenge, dataHex: signerFixture.dataHex }),
    });
    await expect(
      s.verifyAndConsume({
        stakeKey: challenge.stakeAddress,
        challengeId: challenge.challengeId,
        signature: signerFixture.response.COSE_Sign1_hex,
        signatureKey: signerFixture.response.COSE_Key_hex,
      }),
    ).resolves.toBe(signerFixture.stakeAddress);
  });

  it('rejects expired challenges', async () => {
    const s = service();
    const c = await s.createChallenge({ stakeAddress: address });
    now += 600001;
    await expect(
      s.verifyAndConsume({
        stakeKey: address,
        challengeId: c.challengeId,
        ...(await signed(c.dataHex)),
      }),
    ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
  });
  it.each([
    'payload',
    'key',
    'header',
    'identity',
    'malformed',
    'signature',
    'hashed',
    'trailing',
  ])('rejects altered %s without consuming a valid challenge', async (kind) => {
    const s = service();
    const c = await s.createChallenge({ stakeAddress: address });
    const input = {
      stakeKey: address,
      challengeId: c.challengeId,
      ...(await signed(c.dataHex)),
    };
    if (kind === 'payload') Object.assign(input, await signed('00'));
    if (kind === 'key') Object.assign(input, await signed(c.dataHex, otherKey));
    if (kind === 'header')
      Object.assign(input, await signed(c.dataHex, key, addressFor(1)));
    if (kind === 'identity')
      input.stakeKey = addressFor(0, otherKey).to_bech32();
    if (kind === 'malformed') input.signature = 'ff';
    if (kind === 'signature')
      input.signature =
        input.signature.slice(0, -1) +
        (input.signature.endsWith('0') ? '1' : '0');
    if (kind === 'trailing') input.signature += '00';
    if (kind === 'hashed') {
      const cose = cbor.decodeFirstSync(Buffer.from(input.signature, 'hex'), {
        preferMap: true,
      }) as unknown[];
      const unprotected = cose[1] as Map<string, unknown>;
      unprotected.set('hashed', true);
      input.signature = (await cbor.encodeAsync(cose)).toString('hex');
    }
    await expect(s.verifyAndConsume(input)).rejects.toMatchObject({
      response: { code: 'invalid_signature' },
    });
    await expect(
      s.verifyAndConsume({
        stakeKey: address,
        challengeId: c.challengeId,
        ...(await signed(c.dataHex)),
      }),
    ).resolves.toBe(address);
  });
  it('rejects wrong-network and non-reward addresses before issuing data', async () => {
    const s = service();
    await expect(
      s.createChallenge({ stakeAddress: addressFor(1).to_bech32() }),
    ).rejects.toMatchObject({ response: { code: 'wrong_network' } });
    await expect(
      s.createChallenge({ stakeAddress: 'not an address; echo malicious' }),
    ).rejects.toMatchObject({ response: { code: 'invalid_address' } });
    expect(redis.runCommand).not.toHaveBeenCalled();
  });
  it('isolates challenges between deployments sharing Redis', async () => {
    const challenge = await service().createChallenge({
      stakeAddress: address,
    });
    const otherDeployment = new CardanoSignerService(
      {
        getBackend: () => ({ client: Promise.resolve(redis) }),
      } as unknown as Queue,
      new ConfigService({
        AUTH_NETWORK_ID: '0',
        AUTH_LOGIN_DOMAIN: 'other.1694.io',
      }),
    );
    await expect(
      otherDeployment.verifyAndConsume({
        stakeKey: address,
        challengeId: challenge.challengeId,
        ...(await signed(challenge.dataHex)),
      }),
    ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
  });

  it('fails closed on unavailable storage or unconfigured network', async () => {
    redis.runCommand.mockRejectedValueOnce(new Error('unavailable'));
    await expect(
      service().createChallenge({ stakeAddress: address }),
    ).rejects.toMatchObject({ response: { code: 'service_unavailable' } });
    const s = new CardanoSignerService(
      {
        getBackend: () => ({ client: Promise.resolve(redis) }),
      } as unknown as Queue,
      new ConfigService({}),
    );
    await expect(
      s.createChallenge({ stakeAddress: address }),
    ).rejects.toMatchObject({ response: { code: 'service_unavailable' } });
  });
});
