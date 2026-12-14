import { bech32 } from 'bech32';
import { canonicalClaimDrep } from 'src/drep/claim-proof';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import * as cbor from 'cbor';
import {
  Address,
  BaseAddress,
  Credential,
  DRep,
  EnterpriseAddress,
  PrivateKey,
  RewardAddress,
  ScriptHash,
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
    if (name === 'boundChallengeRate') {
      const [rateKey] = args;
      const count = Number(live(rateKey) ?? 0);
      if (count >= 5) return Promise.resolve(0);
      values.set(rateKey, { value: String(count + 1), expires: now + 60000 });
      return Promise.resolve(1);
    }
    if (name === 'boundChallengeIssue') {
      const [id, json, ttl] = args;
      values.set(id, { value: json, expires: now + +ttl * 1000 });
      return Promise.resolve(1);
    }
    if (name === 'boundChallengeConsume') {
      const [id, expected, used] = args;
      if (live(id) !== expected) return Promise.resolve(0);
      values.delete(id);
      values.set(used, { value: '1', expires: now + 600000 });
      return Promise.resolve(1);
    }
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

describe('shared bound stake proofs', () => {
  const binding = { purpose: 'donor_name' as const, sessionId: 'session-one' };
  const issue = (s: CardanoSignerService, stakeAddress = address) =>
    s.createBoundChallenge({
      ...binding,
      stakeAddress,
      context: { donations: ['a'], name: 'Ada' },
      message: (c) =>
        `Naming proof\n${c.stakeAddress}\n${c.nonce}\n${c.issuedAt}\n${c.expiresAt}`,
    });
  it('stores exact bytes, fresh 128-bit nonce, ten minutes and purpose/session/context', async () => {
    const s = service(),
      c = await issue(s);
    expect(c.nonce).toMatch(/^[a-f0-9]{32}$/);
    expect(Date.parse(c.expiresAt) - Date.parse(c.issuedAt)).toBe(600000);
    expect(c.purpose).toBe('donor_name');
    expect(await s.getBoundChallenge(c.challengeId, binding)).toEqual(c);
    expect(
      await s.verifyAndConsume(
        {
          stakeKey: address,
          challengeId: c.challengeId,
          ...(await signed(c.dataHex)),
        },
        binding,
      ),
    ).toBe(address);
    await expect(
      s.getBoundChallenge(c.challengeId, binding),
    ).rejects.toMatchObject({ response: { code: 'challenge_used' } });
  });
  it('cannot cross sign-in, purpose or session; failed checks do not burn the proof', async () => {
    const s = service(),
      c = await issue(s);
    const input = {
      stakeKey: address,
      challengeId: c.challengeId,
      ...(await signed(c.dataHex)),
    };
    await expect(s.verifyAndConsume(input)).rejects.toMatchObject({
      response: { code: 'challenge_expired' },
    });
    await expect(
      s.verifyAndConsume(input, { ...binding, purpose: 'entity_wallet_link' }),
    ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
    await expect(
      s.verifyAndConsume(input, { ...binding, sessionId: 'another-session' }),
    ).rejects.toMatchObject({ response: { code: 'wrong_session' } });
    const login = await s.createChallenge({ stakeAddress: address });
    await expect(
      s.verifyAndConsume(
        {
          ...input,
          challengeId: login.challengeId,
          ...(await signed(login.dataHex)),
        },
        binding,
      ),
    ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
    await expect(s.verifyAndConsume(input, binding)).resolves.toBe(address);
  });
  it('rejects altered bytes, wrong signer, script addresses, expired challenges and races', async () => {
    const s = service(),
      c = await issue(s);
    for (const proof of [
      await signed(c.dataHex + '00'),
      await signed(c.dataHex, otherKey),
    ])
      await expect(
        s.verifyAndConsume(
          { stakeKey: address, challengeId: c.challengeId, ...proof },
          binding,
        ),
      ).rejects.toMatchObject({ response: { code: 'another_address_signed' } });
    const script = RewardAddress.new(
      0,
      Credential.from_scripthash(ScriptHash.from_bytes(Buffer.alloc(28, 1))),
    )
      .to_address()
      .to_bech32();
    await expect(issue(s, script)).rejects.toMatchObject({
      response: { code: 'script_address' },
    });
    const input = {
      stakeKey: address,
      challengeId: c.challengeId,
      ...(await signed(c.dataHex)),
    };
    const results = await Promise.allSettled([
      s.verifyAndConsume(input, binding),
      s.verifyAndConsume(input, binding),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const expired = await issue(s);
    now += 600001;
    await expect(
      s.getBoundChallenge(expired.challengeId, binding),
    ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
  });
  it('caps issued challenges at five per session per minute, without affecting sign-in', async () => {
    const s = service();
    for (let i = 0; i < 5; i++) await issue(s);
    await expect(issue(s)).rejects.toMatchObject({
      status: 429,
      response: { code: 'rate_limited' },
    });
    await expect(
      s.createChallenge({ stakeAddress: address }),
    ).resolves.toHaveProperty('dataHex');
  });
});

it('accepts a browser-wallet stake proof once and does not share it with CardanoSigner', async () => {
  const signer = service();
  const challenge = await signer.createChallenge(
    { stakeAddress: address },
    'browser_wallet',
  );
  const input = {
    stakeKey: address,
    challengeId: challenge.challengeId,
    ...(await signed(challenge.dataHex)),
  };
  await expect(signer.verifyAndConsume(input)).rejects.toMatchObject({
    response: { code: 'challenge_expired' },
  });
  await expect(signer.verifyBrowserWallet(input)).resolves.toBe(address);
  await expect(signer.verifyBrowserWallet(input)).rejects.toMatchObject({
    response: { code: 'challenge_expired' },
  });
});

it('requires the real DRep key and consumes a role-bound challenge once', async () => {
  const signer = service();
  const hash = key.to_public().hash();
  const credential = canonicalClaimDrep(
    DRep.new_key_hash(hash).to_bech32(true),
  );
  const identity = { role: 'drep' as const, credential };
  const challenge = await signer.createGovernanceChallenge(identity);
  const input = { ...identity, challengeId: challenge.challengeId };
  await expect(
    signer.verifyGovernanceChallenge({
      ...input,
      ...(await signed(challenge.dataHex, otherKey)),
    }),
  ).rejects.toMatchObject({ response: { code: 'invalid_signature' } });
  const enterprise = EnterpriseAddress.new(
    0,
    Credential.from_keyhash(hash),
  ).to_address();
  const signature = await signed(challenge.dataHex, key, enterprise);
  const result = await Promise.allSettled([
    signer.verifyGovernanceChallenge({ ...input, ...signature }),
    signer.verifyGovernanceChallenge({ ...input, ...signature }),
  ]);
  expect(result.filter(({ status }) => status === 'fulfilled')).toEqual([
    { status: 'fulfilled', value: { ...identity, networkId: 0 } },
  ]);
  await expect(
    signer.verifyGovernanceChallenge({ ...input, ...signature }),
  ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
});

it.each(['spo', 'committee'] as const)(
  'verifies a single-use raw %s key proof',
  async (role) => {
    const signer = service();
    const prefix = role === 'spo' ? 'pool' : 'cc_hot';
    const credential = bech32.encode(
      prefix,
      bech32.toWords(key.to_public().hash().to_bytes()),
    );
    const identity = { role, credential };
    const challenge = await signer.createGovernanceChallenge(identity);
    const proof = (signerKey: PrivateKey) => ({
      ...identity,
      challengeId: challenge.challengeId,
      signatureKey: signerKey.to_public().to_hex(),
      signature: signerKey.sign(Buffer.from(challenge.dataHex, 'hex')).to_hex(),
    });
    await expect(
      signer.verifyGovernanceChallenge(proof(otherKey)),
    ).rejects.toMatchObject({ response: { code: 'invalid_signature' } });
    await expect(signer.verifyGovernanceChallenge(proof(key))).resolves.toEqual(
      { ...identity, networkId: 0 },
    );
    await expect(
      signer.verifyGovernanceChallenge(proof(key)),
    ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
  },
);

const payment = Credential.from_keyhash(key.to_public().hash());
const other = Credential.from_keyhash(otherKey.to_public().hash());
const enterprise = EnterpriseAddress.new(0, payment).to_address();
const base = BaseAddress.new(0, payment, other).to_address();
it.each([enterprise, base])(
  'binds a Keyholder session to the CIP-30 payment key and address',
  async (paymentAddress) => {
    const signer = service();
    const identity = {
      role: 'keyholder',
      credential: paymentAddress.to_bech32(),
    } as const;
    const challenge = await signer.createGovernanceChallenge(identity);
    expect(Buffer.from(challenge.dataHex, 'hex').toString()).toContain(
      '1694.io Surveys',
    );
    await expect(
      signer.verifyGovernanceChallenge({
        ...identity,
        challengeId: challenge.challengeId,
        ...(await signed(challenge.dataHex, otherKey, paymentAddress)),
      }),
    ).rejects.toMatchObject({ response: { code: 'invalid_signature' } });
    await expect(
      signer.verifyGovernanceChallenge({
        ...identity,
        challengeId: challenge.challengeId,
        ...(await signed(challenge.dataHex, key, addressFor())),
      }),
    ).rejects.toMatchObject({ response: { code: 'invalid_signature' } });
    const proof = {
      ...identity,
      challengeId: challenge.challengeId,
      ...(await signed(challenge.dataHex, key, paymentAddress)),
    };
    await expect(
      signer.verifyGovernanceChallenge(proof),
    ).resolves.toMatchObject(identity);
    await expect(signer.verifyGovernanceChallenge(proof)).rejects.toMatchObject(
      { response: { code: 'challenge_expired' } },
    );
  },
);

it.each([
  [addressFor(), 'invalid_address'],
  [EnterpriseAddress.new(1, payment).to_address(), 'wrong_network'],
  [
    EnterpriseAddress.new(
      0,
      Credential.from_scripthash(ScriptHash.from_hex('ab'.repeat(28))),
    ).to_address(),
    'invalid_address',
  ],
] as const)(
  'rejects invalid Keyholder addresses before issuing a challenge',
  async (paymentAddress, code) => {
    await expect(
      service().createGovernanceChallenge({
        role: 'keyholder',
        credential: paymentAddress.to_bech32(),
      }),
    ).rejects.toMatchObject({ response: { code } });
  },
);
