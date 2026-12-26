import { HttpException, Injectable } from '@nestjs/common';
import {
  Address,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import type {
  RewardAccount,
  ReturnAddressKind,
} from './entity-wallet-links.contract';

const ACCOUNT_TTL_MS = 60_000;
const notFound = (error: unknown) =>
  error instanceof HttpException && error.getStatus() === 404;

/** Parses a reward address; null when it is not one on this network. */
export function rewardCredential(
  stakeAddress: string,
  networkId: number,
): { kind: 'key' | 'script'; hash: string } | null {
  try {
    const address = Address.from_bech32(stakeAddress);
    const reward = RewardAddress.from_address(address);
    if (!reward || address.network_id() !== networkId) return null;
    const credential = reward.payment_cred();
    const key = credential.to_keyhash();
    if (key) return { kind: 'key', hash: key.to_hex() };
    const script = credential.to_scripthash();
    return script ? { kind: 'script', hash: script.to_hex() } : null;
  } catch {
    return null;
  }
}

/** The new chain read of a return address: script type, registration and balance. */
@Injectable()
export class WalletLinkChain {
  private readonly scripts = new Map<string, ReturnAddressKind>();
  private readonly accounts = new Map<
    string,
    { at: number; value: RewardAccount }
  >();

  constructor(private readonly chain: BlockfrostService) {}

  async kind(stakeAddress: string, networkId: number) {
    const credential = rewardCredential(stakeAddress, networkId);
    if (!credential) return null;
    if (credential.kind === 'key') return 'key' as const;
    const known = this.scripts.get(credential.hash);
    if (known) return known;
    let kind: ReturnAddressKind;
    try {
      const { type } = await this.chain.getScript(credential.hash);
      kind =
        type === 'timelock'
          ? 'native_script'
          : /^plutusV\d+$/.test(type)
            ? 'plutus_script'
            : 'unknown_script';
    } catch (error) {
      // An unseen script is not cached: it may appear on chain later.
      if (notFound(error)) return 'unknown_script';
      throw new HttpException(
        { code: 'chain_unavailable', message: 'chain_unavailable' },
        503,
      );
    }
    // A script hash's type never changes once the script is on chain.
    this.scripts.set(credential.hash, kind);
    return kind;
  }

  /** Null when the chain cannot be read; an unseen account is unregistered with nothing in it. */
  async rewardAccount(stakeAddress: string): Promise<RewardAccount | null> {
    const cached = this.accounts.get(stakeAddress);
    if (cached && Date.now() - cached.at < ACCOUNT_TTL_MS) return cached.value;
    let value: RewardAccount;
    try {
      const info = (await this.chain.getStakeAddressInfo(stakeAddress)) as {
        active?: unknown;
        withdrawable_amount?: unknown;
      };
      const balance = info?.withdrawable_amount;
      if (
        typeof info?.active !== 'boolean' ||
        typeof balance !== 'string' ||
        !/^\d+$/.test(balance)
      )
        return null;
      value = { registered: info.active, balance };
    } catch (error) {
      if (!notFound(error)) return null;
      value = { registered: false, balance: '0' };
    }
    this.accounts.set(stakeAddress, { at: Date.now(), value });
    return value;
  }
}
