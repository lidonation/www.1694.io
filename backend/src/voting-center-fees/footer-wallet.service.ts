import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type {
  CachedRead,
  FooterWalletSnapshot,
  SponsorshipTotals,
} from './footer-wallet.contract';
import { platformWallet } from './platform-wallet';

const amount = z.string().regex(/^[0-9]{1,39}$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const balanceTtl = 60_000;
const historyTtl = 15 * 60_000;
const minRefresh = 10_000;

class Snapshot<T> {
  private last?: { value: T; at: number };
  private lastStartedAt = -Infinity;
  private running = false;
  private failed = false;

  constructor(private readonly ttl: number) {}

  read(load: () => Promise<T>, refresh = false): CachedRead<T> {
    const now = Date.now();
    const stale = this.last && (now - this.last.at >= this.ttl || this.failed);
    if (
      !this.running &&
      now - this.lastStartedAt >= (refresh ? minRefresh : this.ttl) &&
      (refresh || !this.last || stale)
    ) {
      this.running = true;
      this.lastStartedAt = now;
      void load()
        .then(
          (value) => {
            this.last = { value, at: Date.now() };
            this.failed = false;
          },
          () => {
            this.failed = true;
          },
        )
        .finally(() => {
          this.running = false;
        });
    }
    if (this.last) {
      return {
        state: stale ? 'stale' : 'available',
        value: this.last.value,
        observedAt: new Date(this.last.at).toISOString(),
        ...(this.running ? { checking: true } : {}),
      };
    }
    return { state: this.running ? 'loading' : 'unavailable' };
  }
}

@Injectable()
export class FooterWalletService {
  private wallet?: { address: string; cache: Snapshot<string> };
  private history?: { network: string; cache: Snapshot<SponsorshipTotals> };

  constructor(
    private readonly config: ConfigService,
    private readonly signer: CardanoSignerService,
    private readonly chain: BlockfrostService,
    private readonly db: DataSource,
  ) {}

  read(network: string, refresh = false): FooterWalletSnapshot {
    if (
      (network !== 'mainnet' && network !== 'preview') ||
      network !== this.config.get('CARDANO_NETWORK')
    ) {
      throw new NotFoundException();
    }
    let address: string | undefined;
    try {
      if (
        this.signer.configuredNetworkId() === (network === 'mainnet' ? 1 : 0)
      ) {
        address = platformWallet(this.config, this.signer)?.address.to_bech32();
      }
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
    }
    if (this.wallet?.address !== address) {
      this.wallet = address
        ? { address, cache: new Snapshot(balanceTtl) }
        : undefined;
    }
    if (this.history?.network !== network) {
      this.history = { network, cache: new Snapshot(historyTtl) };
    }
    return {
      network,
      address:
        address &&
        this.config
          .get<string>('VOTING_CENTER_VERIFIED_DONATION_DESTINATION')
          ?.trim() === `${network}:${address}`
          ? address
          : null,
      balance:
        address && this.wallet
          ? this.wallet.cache.read(() => this.addressBalance(address), refresh)
          : { state: 'unavailable' },
      sponsorship: this.history.cache.read(() => this.sponsorshipTotals()),
    };
  }

  private async addressBalance(address: string) {
    const details = z
      .object({
        address: z.literal(address),
        amount: z.array(z.object({ unit: z.string(), quantity: z.unknown() })),
      })
      .parse(await this.chain.getAddressDetails(address));
    const ada = details.amount.filter(({ unit }) => unit === 'lovelace');
    if (ada.length !== 1) throw new Error('Invalid address balance');
    return amount.parse(ada[0].quantity);
  }

  private async confirmedFee(
    txHash: string,
  ): Promise<{ fee: string | undefined } | null> {
    let response: unknown;
    try {
      response = await this.chain.getTransaction(hash.parse(txHash));
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 404)
        return null;
      throw error;
    }
    const transaction = z
      .object({
        hash: z.literal(txHash),
        block: hash,
        valid_contract: z.boolean(),
        fees: amount.optional().catch(undefined),
      })
      .parse(response);
    return transaction.valid_contract ? { fee: transaction.fees } : null;
  }

  private async sponsorshipTotals(): Promise<SponsorshipTotals> {
    const deadline = Date.now() + 5 * 60_000;
    function checkDeadline() {
      if (Date.now() >= deadline)
        throw new Error('Sponsorship history timed out');
    }
    const rows = await this.db.query<{ tx_hash: string }[]>(
      `SELECT DISTINCT tx_hash FROM voting_center_fee_transaction
       WHERE mode = 'sponsored' AND state = 'confirmed'`,
    );
    const hashes = [...new Set(rows.map(({ tx_hash }) => tx_hash))];
    let transactions = 0n;
    let fees = 0n;
    let complete = true;
    for (let i = 0; i < hashes.length; i += 4) {
      checkDeadline();
      // A settled batch keeps failed refreshes from leaving requests running behind the cache guard.
      const batch = await Promise.allSettled(
        hashes.slice(i, i + 4).map((txHash) => this.confirmedFee(txHash)),
      );
      for (const result of batch) {
        if (result.status === 'rejected') throw result.reason;
        if (!result.value) continue;
        transactions++;
        if (result.value.fee === undefined) complete = false;
        else fees += BigInt(result.value.fee);
      }
    }
    checkDeadline();
    return {
      transactions: transactions.toString(),
      feesLovelace: complete ? fees.toString() : null,
    };
  }
}
