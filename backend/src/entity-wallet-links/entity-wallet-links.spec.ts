import { HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  Credential,
  PrivateKey,
  RewardAddress,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  TRANSACTION_COST,
  plutusDecisionSchema,
  routeFor,
  transactionConfirmations,
} from './entity-wallet-links.contract';
import {
  walletLinkEndSchema,
  walletLinkProofSchema,
} from './entity-wallet-links.contract';
import { linkMetadata, walletLinkMessage } from './entity-wallet-links.service';
import { WalletLinkChain, rewardCredential } from './wallet-link-chain';

const key = RewardAddress.new(
  1,
  Credential.from_keyhash(
    PrivateKey.from_normal_bytes(Buffer.alloc(32, 7)).to_public().hash(),
  ),
)
  .to_address()
  .to_bech32();
const script = (hash: string, network = 1) =>
  RewardAddress.new(
    network,
    Credential.from_scripthash(ScriptHash.from_hex(hash)),
  )
    .to_address()
    .to_bech32();
const notFound = new HttpException('Cardano record not found', 404);

describe('walletLinkMessage', () => {
  const context = {
    network: 'mainnet' as const,
    entityId: 'ent_7q4km2xd',
    entityName: 'Kijani Labs',
    action: `${'f'.repeat(64)}#0`,
  };
  const challenge = {
    stakeAddress: key,
    nonce: '041608b12596a19178d9434cf1a2c4bc',
    issuedAt: '2026-12-02T18:40:00.000Z',
    expiresAt: '2026-12-02T18:50:00.000Z',
  };

  it('is the text of spec 17 section 8.3 on mainnet, to the second', () => {
    const lines = walletLinkMessage(context, challenge).split('\n');
    expect(lines).toEqual([
      '1694.io: control of a stake address',
      'Site: https://www.1694.io',
      'Network: Cardano mainnet',
      'Entity: Kijani Labs (ent_7q4km2xd)',
      expect.stringMatching(/^Governance action: gov_action1[a-z0-9]{59}$/),
      `Stake address: ${key}`,
      'Nonce: 041608b12596a19178d9434cf1a2c4bc',
      'Issued: 2026-12-02T18:40:00Z',
      'Expires: 2026-12-02T18:50:00Z',
      'Sign this only on 1694.io.',
    ]);
  });

  it('has a first line no sign-in message can have', () => {
    expect(walletLinkMessage(context, challenge).startsWith('{')).toBe(false);
  });

  it.each(['Kijani\nNonce: 00', 'Kijani\u2028Labs', '', 'x'.repeat(1001)])(
    'refuses an entity name that could forge a line: %j',
    (entityName) => {
      expect(() =>
        walletLinkMessage({ ...context, entityName }, challenge),
      ).toThrow(HttpException);
    },
  );
});

describe('wallet-link inputs', () => {
  it('bounds proofs and reasons', () => {
    const proof = {
      challengeId: '7b0d4a0e-3b0a-4d6e-9f7a-1c2b3d4e5f60',
      action: `${'a'.repeat(64)}#0`,
      signature: 'aa',
      signatureKey: 'bb',
    };
    expect(walletLinkProofSchema.parse(proof).method).toBe('signed_message');
    for (const bad of [
      { ...proof, method: 'transaction' },
      { ...proof, signature: 'zz' },
      { ...proof, stakeKey: key },
      { ...proof, action: `${'a'.repeat(64)}#256` },
    ])
      expect(walletLinkProofSchema.safeParse(bad).success).toBe(false);
    expect(walletLinkEndSchema.safeParse({ reason: '  ' }).success).toBe(false);
    expect(
      walletLinkEndSchema.safeParse({ reason: 'x'.repeat(1001) }).success,
    ).toBe(false);
    expect(walletLinkEndSchema.parse({ reason: ' Moved ' }).reason).toBe(
      'Moved',
    );
  });

  it('names one route per kind; only a key address signs a message', () => {
    expect(routeFor('key')).toBe('signed_message');
    expect(routeFor('native_script')).toBe('transaction');
    expect(routeFor('plutus_script')).toBe('person');
    expect(routeFor('unknown_script')).toBe('person');
  });
});

describe('WalletLinkChain', () => {
  const chainWith = (
    impl: Partial<Record<keyof BlockfrostService, unknown>>,
  ) => {
    const chain = {
      getScript: vi.fn(),
      getStakeAddressInfo: vi.fn(),
      ...impl,
    };
    return {
      chain,
      reader: new WalletLinkChain(chain as unknown as BlockfrostService),
    };
  };

  it('reads a key address without the chain and refuses another network', async () => {
    const { chain, reader } = chainWith({});
    await expect(reader.kind(key, 1)).resolves.toBe('key');
    await expect(reader.kind(key, 0)).resolves.toBeNull();
    expect(rewardCredential('addr1notreal', 1)).toBeNull();
    expect(chain.getScript).not.toHaveBeenCalled();
  });

  it('tells native from Plutus scripts, caches seen scripts and not unseen ones', async () => {
    const types: Record<string, string> = {
      ['1'.repeat(56)]: 'timelock',
      ['2'.repeat(56)]: 'plutusV3',
    };
    const getScript = vi.fn((hash: string) =>
      types[hash]
        ? Promise.resolve({ type: types[hash] })
        : Promise.reject(notFound),
    );
    const { reader } = chainWith({ getScript });
    await expect(reader.kind(script('1'.repeat(56)), 1)).resolves.toBe(
      'native_script',
    );
    await expect(reader.kind(script('2'.repeat(56)), 1)).resolves.toBe(
      'plutus_script',
    );
    await expect(reader.kind(script('3'.repeat(56)), 1)).resolves.toBe(
      'unknown_script',
    );
    await reader.kind(script('1'.repeat(56)), 1);
    await reader.kind(script('3'.repeat(56)), 1);
    expect(getScript).toHaveBeenCalledTimes(4);
  });

  it('refuses to guess a script kind when the chain cannot be read', async () => {
    const { reader } = chainWith({
      getScript: () => Promise.reject(new HttpException('down', 503)),
    });
    await expect(reader.kind(script('4'.repeat(56)), 1)).rejects.toMatchObject({
      status: 503,
    });
  });

  it('reads registration and balance; an unseen account is unregistered and empty', async () => {
    const accounts: Record<string, unknown> = {
      [key]: { active: true, withdrawable_amount: '9007199254740993' },
      [script('5'.repeat(56))]: { active: 'yes', withdrawable_amount: 1 },
    };
    const { reader } = chainWith({
      getStakeAddressInfo: (a: string) =>
        a in accounts ? Promise.resolve(accounts[a]) : Promise.reject(notFound),
    });
    await expect(reader.rewardAccount(key)).resolves.toEqual({
      registered: true,
      balance: '9007199254740993',
    });
    await expect(reader.rewardAccount(script('6'.repeat(56)))).resolves.toEqual(
      { registered: false, balance: '0' },
    );
    await expect(
      reader.rewardAccount(script('5'.repeat(56))),
    ).resolves.toBeNull();
  });

  it('returns null, not a guess, when the account read fails', async () => {
    const { reader } = chainWith({
      getStakeAddressInfo: () => Promise.reject(new HttpException('down', 503)),
    });
    await expect(reader.rewardAccount(key)).resolves.toBeNull();
  });
});

describe('#520 transaction route rules', () => {
  it('offers the route on Preview at 432 blocks and on mainnet only once a depth is set', () => {
    expect(transactionConfirmations('preview')).toBe(432);
    expect(transactionConfirmations('preview', '10')).toBe(432);
    expect(transactionConfirmations('mainnet')).toBeNull();
    expect(transactionConfirmations('mainnet', 'abc')).toBeNull();
    expect(transactionConfirmations('mainnet', '2160')).toBe(2160);
  });

  it('states the cost #519 measured', () => {
    expect(TRANSACTION_COST).toEqual({
      feeLovelace: '181385',
      depositLovelace: '2000000',
    });
  });

  it('writes the action as hash and index, and keeps every string within 64 bytes', () => {
    const hash = 'b'.repeat(64);
    expect(linkMetadata('ent_7q4km2xd', `${hash}#1`, 'a'.repeat(32))).toEqual({
      '1694': {
        entity: 'ent_7q4km2xd',
        action: [hash, 1],
        nonce: 'a'.repeat(32),
      },
    });
    expect(() =>
      linkMetadata('e'.repeat(65), `${hash}#1`, 'a'.repeat(32)),
    ).toThrow(HttpException);
  });

  it('refuses a refusal without a reason', () => {
    expect(
      plutusDecisionSchema.safeParse({ decision: 'publish' }).success,
    ).toBe(true);
    expect(plutusDecisionSchema.safeParse({ decision: 'refuse' }).success).toBe(
      false,
    );
    expect(
      plutusDecisionSchema.safeParse({ decision: 'refuse', reason: '  ' })
        .success,
    ).toBe(false);
    expect(
      plutusDecisionSchema.safeParse({
        decision: 'publish',
        reason: 'x',
        extra: 1,
      }).success,
    ).toBe(false);
  });
});
