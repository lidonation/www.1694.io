import { InjectQueue } from '@nestjs/bullmq';
import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as cbor from 'cbor';
import {
  Address,
  Ed25519Signature,
  PublicKey,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { Queues } from '../queue/queue.types';
import type {
  CardanoSignerChallenge,
  CardanoSignerChallengeInput,
} from './auth.dto';

import type {
  BoundChallenge,
  ProofBinding,
  StakeSignature,
} from './bound-challenge.contract';

import type {
  GovernanceLogin,
  GovernanceSignIn,
} from './governance-session.contract';
import { canonicalClaimDrep } from 'src/drep/claim-proof';
import { verifyCoseSign1, verifyGovtoolProof } from './govtool-proof';
import { paymentKeyHash } from './payment-credential';
import { loginDomain } from './login-domain';
import { committeeHotKey, poolKey } from './role-credential';

type GovernanceChallenge = GovernanceSignIn & {
  challengeId: string;
  networkId: number;
  dataHex: string;
  expiresAt: string;
};

type RedisClient = Awaited<ReturnType<Queue['getBackend']>['client']>;

const TEN_MINUTES = 600;
const consumeScript = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;
// One live challenge per address per window: repeat requests (including a
// stranger's) receive that same challenge instead of a lock-out.
const issueScript = `local current = redis.call('GET', KEYS[1])
if current then
  local existing = redis.call('GET', ARGV[1] .. current)
  if existing then return existing end
end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4])
redis.call('SET', ARGV[1] .. ARGV[2], ARGV[3], 'EX', ARGV[5])
return ARGV[3]`;
const boundRateScript = `local count = tonumber(redis.call('GET', KEYS[1]) or '0')
if count >= 5 then return 0 end
redis.call('INCR', KEYS[1])
if count == 0 then redis.call('EXPIRE', KEYS[1], 60) end
return 1`;
const boundIssueScript = `redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
return 1`;
const boundConsumeScript = `if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('DEL', KEYS[1])
redis.call('SET', ARGV[2], '1', 'EX', 600)
return 1`;
const ISSUE_WINDOW = 10;
const fail = (code: string, status = 401): never => {
  throw new HttpException({ code, message: code }, status);
};
const isMap = (value: unknown): value is Map<unknown, unknown> =>
  value instanceof Map;
const singleCbor = (hex: string): unknown => {
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(hex) || hex.length > 32768)
    throw new Error('Invalid COSE');
  const values: unknown[] = cbor.decodeAllSync(Buffer.from(hex, 'hex'), {
    preferMap: true,
  });
  if (values.length !== 1) throw new Error('Invalid COSE');
  return values[0];
};

@Injectable()
export class CardanoSignerService {
  constructor(
    @InjectQueue(Queues.DREP_CLAIM) private readonly queue: Queue,
    private readonly config: ConfigService,
  ) {}

  private client?: Promise<RedisClient>;

  private redis(): Promise<RedisClient> {
    this.client ??= this.connect();
    return this.client;
  }

  private async connect(): Promise<RedisClient> {
    try {
      const client = await this.queue.getBackend().client;
      client.defineCommand('authChallengeIssue', {
        numberOfKeys: 1,
        lua: issueScript,
      });
      client.defineCommand('authChallengeConsume', {
        numberOfKeys: 1,
        lua: consumeScript,
      });
      client.defineCommand('boundChallengeRate', {
        numberOfKeys: 1,
        lua: boundRateScript,
      });
      client.defineCommand('boundChallengeIssue', {
        numberOfKeys: 1,
        lua: boundIssueScript,
      });
      client.defineCommand('boundChallengeConsume', {
        numberOfKeys: 1,
        lua: boundConsumeScript,
      });
      return client;
    } catch {
      this.client = undefined;
      return fail('service_unavailable', 503);
    }
  }

  private networkId(): number {
    const explicit = this.config.get<string>('AUTH_NETWORK_ID');
    if (explicit === '0' || explicit === '1') return Number(explicit);
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network === 'mainnet') return 1;
    if (network === 'preview' || network === 'preprod') return 0;
    return fail('service_unavailable', 503);
  }

  private domain(): string {
    return loginDomain(this.config);
  }

  private prefix(networkId: number): string {
    return `1694:signer:${createHash('sha256').update(`${this.domain()}:${networkId}`).digest('hex').slice(0, 24)}`;
  }

  private address(stakeAddress: string, bound = false) {
    try {
      const address = Address.from_bech32(stakeAddress);
      const reward = RewardAddress.from_address(address);
      if (reward?.payment_cred().to_scripthash() && bound)
        return fail('script_address', 400);
      if (!reward?.payment_cred().to_keyhash())
        return fail('invalid_address', 400);
      return { address, canonical: address.to_bech32() };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      return fail('invalid_address', 400);
    }
  }

  private signInPrefix(
    networkId: number,
    purpose: 'cardano_signer' | 'browser_wallet',
  ) {
    const prefix = this.prefix(networkId);
    return purpose === 'browser_wallet' ? `${prefix}:browser-wallet` : prefix;
  }

  verifyBrowserWallet(input: StakeSignature) {
    return this.verifyAndConsume(input, undefined, 'browser_wallet');
  }

  async createChallenge(
    input: CardanoSignerChallengeInput,
    purpose: 'cardano_signer' | 'browser_wallet' = 'cardano_signer',
  ): Promise<CardanoSignerChallenge> {
    const { address, canonical } = this.address(input.stakeAddress);
    const networkId = this.networkId();
    if (address.network_id() !== networkId) return fail('wrong_network', 400);
    const challengeId = randomUUID();
    const expiresAt = new Date(Date.now() + TEN_MINUTES * 1000).toISOString();
    const dataHex = Buffer.from(
      JSON.stringify({
        purpose:
          purpose === 'browser_wallet'
            ? 'Sign in to 1694.io with your browser wallet'
            : 'Sign in to 1694.io',
        domain: this.domain(),
        networkId,
        stakeAddress: canonical,
        challengeId,
        expiresAt,
      }),
    ).toString('hex');
    const challenge: CardanoSignerChallenge = {
      challengeId,
      stakeAddress: canonical,
      dataHex,
      expiresAt,
      networkId,
    };
    const prefix = this.signInPrefix(networkId, purpose);
    const addressHash = createHash('sha256').update(canonical).digest('hex');
    try {
      const client = await this.redis();
      const issued: unknown = await client.runCommand('authChallengeIssue', [
        `${prefix}:issued:${addressHash}`,
        `${prefix}:challenge:`,
        challengeId,
        JSON.stringify(challenge),
        String(ISSUE_WINDOW),
        String(TEN_MINUTES),
      ]);
      if (typeof issued !== 'string') throw new Error('Not issued');
      return JSON.parse(issued) as CardanoSignerChallenge;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      return fail('service_unavailable', 503);
    }
  }

  private governanceIdentity(input: GovernanceSignIn): GovernanceSignIn {
    if (input.role === 'drep') {
      return {
        role: input.role,
        credential: canonicalClaimDrep(input.credential),
      };
    }
    if (input.role === 'spo' || input.role === 'committee') {
      const key =
        input.role === 'spo'
          ? poolKey(input.credential)
          : committeeHotKey(input.credential);
      if (!key || key.script) return fail('invalid_credential', 400);
      return { role: input.role, credential: input.credential };
    }
    if (input.role === 'keyholder') {
      let address: Address;
      try {
        address = Address.from_bech32(input.credential);
      } catch {
        return fail('invalid_address', 400);
      }
      if (!paymentKeyHash(address)) return fail('invalid_address', 400);
      if (address.network_id() !== this.networkId())
        return fail('wrong_network', 400);
      return { role: input.role, credential: address.to_bech32() };
    }
    const { address, canonical } = this.address(input.credential, true);
    if (address.network_id() !== this.networkId())
      return fail('wrong_network', 400);
    return { role: input.role, credential: canonical };
  }

  async createGovernanceChallenge(
    input: GovernanceSignIn,
  ): Promise<GovernanceChallenge> {
    const identity = this.governanceIdentity(input);
    const networkId = this.networkId();
    const challengeId = randomUUID();
    const expiresAt = new Date(Date.now() + TEN_MINUTES * 1000).toISOString();
    const dataHex = Buffer.from(
      JSON.stringify({
        purpose:
          identity.role === 'stakeholder'
            ? 'Sign in to 1694.io as a Cardanizen / Stakeholder'
            : identity.role === 'keyholder'
              ? 'Sign in to 1694.io Surveys'
              : 'Sign in to the 1694.io Voting Center',
        domain: this.domain(),
        ...identity,
        networkId,
        challengeId,
        expiresAt,
      }),
    ).toString('hex');
    const challenge = {
      ...identity,
      networkId,
      challengeId,
      expiresAt,
      dataHex,
    };
    const prefix = `${this.prefix(networkId)}:governance:${identity.role}`;
    const fingerprint = createHash('sha256')
      .update(identity.credential)
      .digest('hex');
    try {
      const client = await this.redis();
      const issued: unknown = await client.runCommand('authChallengeIssue', [
        `${prefix}:issued:${fingerprint}`,
        `${prefix}:challenge:`,
        challengeId,
        JSON.stringify(challenge),
        String(ISSUE_WINDOW),
        String(TEN_MINUTES),
      ]);
      if (typeof issued !== 'string') throw new Error('Not issued');
      return JSON.parse(issued) as GovernanceChallenge;
    } catch {
      return fail('service_unavailable', 503);
    }
  }

  async verifyGovernanceChallenge(
    input: GovernanceLogin,
  ): Promise<GovernanceSignIn & { networkId: number }> {
    const identity = this.governanceIdentity(input);
    const networkId = this.networkId();
    const id = `${this.prefix(networkId)}:governance:${identity.role}:challenge:${input.challengeId}`;
    const client = await this.redis();
    let stored: string | null;
    try {
      stored = await client.get(id);
    } catch {
      return fail('service_unavailable', 503);
    }
    if (!stored) return fail('challenge_expired');
    const challenge = JSON.parse(stored) as GovernanceChallenge;
    if (Date.parse(challenge.expiresAt) <= Date.now())
      return fail('challenge_expired');
    if (
      challenge.role !== identity.role ||
      challenge.credential !== identity.credential ||
      challenge.networkId !== networkId
    )
      return fail('invalid_signature');
    try {
      if (identity.role === 'spo' || identity.role === 'committee') {
        const expected =
          identity.role === 'spo'
            ? poolKey(identity.credential)
            : committeeHotKey(identity.credential);
        if (
          !expected ||
          expected.script ||
          input.signatureKey.length !== 64 ||
          input.signature.length !== 128
        )
          return fail('invalid_signature');
        const key = PublicKey.from_hex(input.signatureKey);
        if (
          key.hash().to_hex() !== expected.hash ||
          !key.verify(
            Buffer.from(challenge.dataHex, 'hex'),
            Ed25519Signature.from_hex(input.signature),
          )
        )
          return fail('invalid_signature');
      } else if (identity.role === 'keyholder') {
        const address = Address.from_bech32(identity.credential);
        await verifyCoseSign1({
          key: input.signatureKey,
          signature: input.signature,
          message: Buffer.from(challenge.dataHex, 'hex').toString('utf8'),
          keyHash: paymentKeyHash(address)?.to_hex(),
          addresses: [Buffer.from(address.to_bytes())],
        });
      } else {
        await verifyGovtoolProof({
          identifier: identity.credential,
          key: input.signatureKey,
          signature: input.signature,
          message: Buffer.from(challenge.dataHex, 'hex').toString('utf8'),
          networkId,
        });
      }
    } catch {
      return fail('invalid_signature');
    }
    let consumed: unknown;
    try {
      consumed = await client.runCommand('authChallengeConsume', [id, stored]);
    } catch {
      return fail('service_unavailable', 503);
    }
    if (consumed !== 1) return fail('challenge_expired');
    return { ...identity, networkId };
  }

  configuredNetworkId() {
    return this.networkId();
  }

  /** Shared by donor naming and entity wallet links, never by sign-in. */
  async createBoundChallenge<T>(
    input: ProofBinding & {
      stakeAddress: string;
      context: T;
      message: (challenge: BoundChallenge<T>) => string | Promise<string>;
    },
  ): Promise<BoundChallenge<T>> {
    const { address, canonical } = this.address(input.stakeAddress, true);
    const networkId = this.networkId();
    if (address.network_id() !== networkId) return fail('wrong_network', 400);
    if (!input.sessionId) return fail('wrong_session');
    const issuedAt = new Date().toISOString();
    const challenge: BoundChallenge<T> = {
      challengeId: randomUUID(),
      stakeAddress: canonical,
      networkId,
      dataHex: '',
      purpose: input.purpose,
      sessionId: input.sessionId,
      nonce: randomBytes(16).toString('hex'),
      issuedAt,
      expiresAt: new Date(
        Date.parse(issuedAt) + TEN_MINUTES * 1000,
      ).toISOString(),
      context: input.context,
    };
    const prefix = `${this.prefix(networkId)}:proof:${input.purpose}`;
    const sessionHash = createHash('sha256')
      .update(input.sessionId)
      .digest('hex');
    try {
      const client = await this.redis();
      const allowed: unknown = await client.runCommand('boundChallengeRate', [
        `${prefix}:rate:${sessionHash}`,
      ]);
      if (allowed === 0) return fail('rate_limited', 429);
      if (allowed !== 1) throw new Error('Not permitted');
      challenge.dataHex = Buffer.from(
        await input.message(challenge),
        'utf8',
      ).toString('hex');
      const issued: unknown = await client.runCommand('boundChallengeIssue', [
        `${prefix}:challenge:${challenge.challengeId}`,
        JSON.stringify(challenge),
        String(TEN_MINUTES),
      ]);
      if (issued !== 1) throw new Error('Not issued');
      return challenge;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      return fail('service_unavailable', 503);
    }
  }

  async getBoundChallenge<T>(
    challengeId: string,
    binding: ProofBinding,
  ): Promise<BoundChallenge<T>> {
    const prefix = `${this.prefix(this.networkId())}:proof:${binding.purpose}`;
    try {
      const client = await this.redis();
      const stored = await client.get(`${prefix}:challenge:${challengeId}`);
      if (!stored) {
        if (await client.get(`${prefix}:used:${challengeId}`))
          return fail('challenge_used');
        return fail('challenge_expired');
      }
      const challenge = JSON.parse(stored) as BoundChallenge<T>;
      if (Date.parse(challenge.expiresAt) <= Date.now())
        return fail('challenge_expired');
      if (challenge.purpose !== binding.purpose) return fail('wrong_purpose');
      if (challenge.sessionId !== binding.sessionId)
        return fail('wrong_session');
      return challenge;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      return fail('service_unavailable', 503);
    }
  }

  async verifyAndConsume(
    input: StakeSignature,
    binding?: ProofBinding,
    purpose: 'cardano_signer' | 'browser_wallet' = 'cardano_signer',
  ): Promise<string> {
    if (!input.challengeId) return fail('challenge_expired');
    const networkId = this.networkId();
    const prefix = binding
      ? `${this.prefix(networkId)}:proof:${binding.purpose}`
      : this.signInPrefix(networkId, purpose);
    const id = `${prefix}:challenge:${input.challengeId}`;
    if (binding) await this.getBoundChallenge(input.challengeId, binding);
    const client = await this.redis();
    let stored: string | null;
    try {
      stored = await client.get(id);
    } catch {
      return fail('service_unavailable', 503);
    }
    if (!stored) return fail('challenge_expired');
    const challenge = JSON.parse(stored) as CardanoSignerChallenge;
    if (Date.parse(challenge.expiresAt) <= Date.now())
      return fail('challenge_expired');
    if (challenge.networkId !== networkId) return fail('wrong_network', 400);
    try {
      const { address, canonical } = this.address(input.stakeKey);
      if (canonical !== challenge.stakeAddress)
        throw new Error('Identity mismatch');
      const key = singleCbor(input.signatureKey);
      const cose = singleCbor(input.signature);
      if (
        !isMap(key) ||
        key.get(1) !== 1 ||
        key.get(3) !== -8 ||
        key.get(-1) !== 6
      )
        throw new Error('Invalid key');
      const publicBytes = key.get(-2);
      if (!Buffer.isBuffer(publicBytes) || publicBytes.length !== 32)
        throw new Error('Invalid key');
      const publicKey = PublicKey.from_bytes(publicBytes);
      if (
        RewardAddress.from_address(address)
          ?.payment_cred()
          .to_keyhash()
          ?.to_hex() !== publicKey.hash().to_hex()
      )
        throw new Error('Wrong key');
      if (!Array.isArray(cose) || cose.length !== 4)
        throw new Error('Invalid signature');
      const [headerBytes, unprotected, payload, signatureBytes] =
        cose as unknown[];
      if (
        !Buffer.isBuffer(headerBytes) ||
        !Buffer.isBuffer(payload) ||
        !Buffer.isBuffer(signatureBytes) ||
        signatureBytes.length !== 64
      )
        throw new Error('Invalid signature');
      const header = singleCbor(headerBytes.toString('hex'));
      if (!isMap(header)) throw new Error('Invalid protected header');
      const protectedAddress = header.get('address');
      if (
        header.get(1) !== -8 ||
        !Buffer.isBuffer(protectedAddress) ||
        !protectedAddress.equals(Buffer.from(address.to_bytes()))
      )
        throw new Error('Wrong protected address');
      if (
        !isMap(unprotected) ||
        unprotected.get('hashed') === true ||
        !payload.equals(Buffer.from(challenge.dataHex, 'hex'))
      )
        throw new Error('Wrong payload');
      const signedBytes = await cbor.encodeAsync([
        'Signature1',
        headerBytes,
        Buffer.alloc(0),
        payload,
      ]);
      if (
        !publicKey.verify(
          signedBytes,
          Ed25519Signature.from_bytes(signatureBytes),
        )
      )
        throw new Error('Invalid signature');
    } catch {
      return fail(binding ? 'another_address_signed' : 'invalid_signature');
    }
    // Compare-and-delete prevents two replicas accepting the same signed challenge.
    let consumed: unknown;
    try {
      consumed = await client.runCommand(
        binding ? 'boundChallengeConsume' : 'authChallengeConsume',
        binding
          ? [id, stored, `${prefix}:used:${input.challengeId}`]
          : [id, stored],
      );
    } catch {
      return fail('service_unavailable', 503);
    }
    if (consumed !== 1)
      return fail(binding ? 'challenge_used' : 'challenge_expired');
    return challenge.stakeAddress;
  }
}
