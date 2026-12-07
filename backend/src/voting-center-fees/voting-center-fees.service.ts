import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { z } from 'zod';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { GovernanceSessionService } from '../auth/governance-session.service';
import {
  ADDRESS_UTXO_PAGE_SIZE,
  BlockfrostService,
} from '../blockfrost/blockfrost.service';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { FeeStore } from './fee-store';
import {
  buildFeeTransaction,
  inputRef,
  paymentAddress,
  verifyWalletWitnesses,
} from './fee-transaction';
import {
  feeChoiceSchema,
  feeError,
  MIN_DONATION,
  SPONSORED_LIMIT,
} from './fees.contract';
import type { FeeDraft, FeeSubmission, VotingIntent } from './fees.contract';

const TTL_SLOTS = 300;
// Bounds the chain lookups one build can spend verifying a large wallet address.
const WALLET_UTXO_PAGES = 10;
const providerInputSchema = z.object({
  address: z.string(),
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  output_index: z.number().int().min(0).max(65535),
  amount: z.tuple([
    z.object({
      unit: z.literal('lovelace'),
      quantity: z.string().regex(/^[1-9][0-9]{0,15}$/),
    }),
  ]),
  data_hash: z.null().optional(),
  inline_datum: z.null().optional(),
  reference_script_hash: z.null().optional(),
});
function providerInputs(raw: unknown, address: C.Address) {
  if (!Array.isArray(raw)) return feeError('chain_unavailable', 503);
  return raw.flatMap((entry: unknown) => {
    const parsed = providerInputSchema.safeParse(entry);
    if (!parsed.success || parsed.data.address !== address.to_bech32())
      return [];
    return [
      C.TransactionUnspentOutput.new(
        C.TransactionInput.new(
          C.TransactionHash.from_hex(parsed.data.tx_hash),
          parsed.data.output_index,
        ),
        C.TransactionOutput.new(
          address,
          C.Value.new(C.BigNum.from_str(parsed.data.amount[0].quantity)),
        ),
      ),
    ];
  });
}

@Injectable()
export class VotingCenterFeesService {
  private readonly logger = new Logger(VotingCenterFeesService.name);

  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly network: CardanoSignerService,
    private readonly chain: BlockfrostService,
    private readonly store: FeeStore,
    private readonly config: ConfigService,
  ) {}

  private platform() {
    const encoded = this.config.get<string>(
      'VOTING_CENTER_PLATFORM_PAYMENT_KEY',
    );
    if (!encoded) return undefined;
    try {
      const key = C.PrivateKey.from_bech32(encoded.trim());
      const keyHash = key.to_public().hash();
      const address = C.EnterpriseAddress.new(
        this.network.configuredNetworkId(),
        C.Credential.from_keyhash(keyHash),
      ).to_address();
      return { key, keyHash, address };
    } catch {
      return feeError('sponsorship_unavailable', 409);
    }
  }

  private async slot() {
    const parsed = z
      .object({
        slot: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER - TTL_SLOTS),
      })
      .safeParse(await this.chain.getLatestBlock());
    if (!parsed.success) return feeError('chain_unavailable', 503);
    return parsed.data.slot;
  }

  /** Called by Voting Center action services with server-authored metadata/votes. */
  async build(
    request: Request,
    intent: VotingIntent,
    rawChoice: unknown,
  ): Promise<FeeDraft> {
    const identity = await this.sessions.require(request, intent.role);
    const choice = feeChoiceSchema.safeParse(rawChoice);
    if (!choice.success) return feeError('invalid_fee_choice');
    const { mode, wallet } = choice.data;
    const donation =
      choice.data.donationLovelace === undefined
        ? undefined
        : BigInt(choice.data.donationLovelace);
    if (donation !== undefined && donation < MIN_DONATION)
      return feeError('donation_below_minimum');
    const sponsored = mode === 'sponsored';
    if (sponsored && (await this.store.quota(identity)) >= SPONSORED_LIMIT)
      return feeError('sponsorship_limit_reached', 409);
    const platform =
      sponsored || donation !== undefined ? this.platform() : undefined;
    if ((sponsored || donation !== undefined) && !platform)
      return feeError('sponsorship_unavailable', 409);
    const network = this.network.configuredNetworkId();
    const signer =
      identity.role === 'drep'
        ? C.DRep.from_bech32(identity.credential).to_key_hash()
        : C.RewardAddress.from_address(
            C.Address.from_bech32(identity.credential),
          )
            ?.payment_cred()
            .to_keyhash();
    if (!signer) return feeError('invalid_governance_signer', 403);

    let walletAddress: C.Address | undefined;
    let walletInputs: C.TransactionUnspentOutput[] | undefined;
    if (!sponsored || donation !== undefined) {
      if (!wallet) return feeError('wallet_funding_required');
      try {
        walletAddress = /^(?:[0-9a-f]{2})+$/i.test(wallet.changeAddress)
          ? C.Address.from_hex(wallet.changeAddress)
          : C.Address.from_bech32(wallet.changeAddress);
        paymentAddress(walletAddress, network);
        walletInputs = wallet.utxos.map((utxo) =>
          C.TransactionUnspentOutput.from_hex(utxo),
        );
        if (
          new Set(walletInputs.map((utxo) => inputRef(utxo.input()))).size !==
          walletInputs.length
        )
          return feeError('duplicate_transaction_input');
      } catch {
        return feeError('invalid_wallet_funding');
      }
    }

    const [slot, protocol]: [number, unknown] = await Promise.all([
      this.slot(),
      this.chain.getEpochParameters() as Promise<unknown>,
    ]);
    const ttl = slot + TTL_SLOTS;
    let platformInputs: C.TransactionUnspentOutput[] = [];
    if (sponsored && platform) {
      try {
        platformInputs = providerInputs(
          await this.chain.getAddressUtxos(platform.address.to_bech32()),
          platform.address,
        );
      } catch (error) {
        if (!(error instanceof HttpException && error.getStatus() === 404))
          throw error;
      }
      const reserved = await this.store.reserved(
        platformInputs.map((input) => inputRef(input.input())),
        slot,
      );
      platformInputs = platformInputs.filter(
        (input) => !reserved.has(inputRef(input.input())),
      );
    }
    const draft = buildFeeTransaction({
      mode,
      donation,
      walletAddress,
      walletInputs,
      platformAddress: platform?.address,
      platformInputs,
      signer,
      intent,
      ttl,
      protocol,
    });
    if (walletInputs) await this.verifyFunding(draft, walletInputs);
    await this.store.save(
      identity,
      draft,
      slot,
      ttl,
      sponsored ? platform?.keyHash.to_hex() : undefined,
    );
    const { txHash, unsignedTx, feeLovelace } = draft;
    return { txHash, unsignedTx, feeLovelace, mode };
  }

  private async verifyFunding(
    draft: FeeDraft & { feeInputs: string[] },
    candidates: C.TransactionUnspentOutput[],
  ) {
    const inputs = C.FixedTransaction.from_hex(draft.unsignedTx)
      .body()
      .inputs();
    const required = new Set(
      Array.from({ length: inputs.len() }, (_, i) => inputRef(inputs.get(i))),
    );
    for (const ref of draft.feeInputs) required.delete(ref);
    const claimed = new Map<string, C.TransactionUnspentOutput[]>();
    for (const candidate of candidates) {
      if (!required.has(inputRef(candidate.input()))) continue;
      const bech32 = candidate.output().address().to_bech32();
      claimed.set(bech32, [...(claimed.get(bech32) ?? []), candidate]);
    }
    // Never trust the wallet's claimed amount or input owner for a co-signed spend.
    for (const owned of claimed.values()) {
      const confirmed = await this.addressInputs(
        owned[0].output().address(),
        new Set(owned.map((input) => inputRef(input.input()))),
      );
      for (const input of owned) {
        const ref = inputRef(input.input());
        if (confirmed.get(ref) !== input.output().amount().coin().to_str())
          return feeError('invalid_wallet_funding');
        required.delete(ref);
      }
    }
    if (required.size) return feeError('invalid_wallet_funding');
  }

  private async addressInputs(address: C.Address, wanted: Set<string>) {
    const confirmed = new Map<string, string>();
    for (let page = 1; page <= WALLET_UTXO_PAGES; page++) {
      let raw: unknown;
      try {
        raw = await this.chain.getAddressUtxos(address.to_bech32(), page);
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() === 404) break;
        throw error;
      }
      for (const input of providerInputs(raw, address)) {
        const ref = inputRef(input.input());
        if (wanted.has(ref))
          confirmed.set(ref, input.output().amount().coin().to_str());
      }
      if (
        confirmed.size === wanted.size ||
        (raw as unknown[]).length < ADDRESS_UTXO_PAGE_SIZE
      )
        break;
    }
    return confirmed;
  }

  async submit(request: Request, form: FeeSubmission) {
    const identity = await this.sessions.require(request);
    const { txHash, walletCbor } = form;
    const row = await this.store.find(identity, txHash);
    if (row.state !== 'draft') return { txHash, state: row.state };
    const tx = C.FixedTransaction.from_hex(row.unsigned_tx);
    if (tx.transaction_hash().to_hex() !== txHash)
      return feeError('transaction_body_changed');
    for (const witness of verifyWalletWitnesses(
      tx,
      row.wallet_signers,
      walletCbor,
    ))
      tx.add_vkey_witness(witness);
    const platform = row.mode === 'sponsored' ? this.platform() : undefined;
    if (
      row.mode === 'sponsored' &&
      (!platform || platform.keyHash.to_hex() !== row.platform_key)
    )
      return feeError('sponsorship_unavailable', 409);
    const slot = await this.slot();
    const reservation = await this.store.beginSubmission(
      identity,
      txHash,
      slot,
    );
    if (reservation !== 'started') return { txHash, state: reservation };
    if (platform) tx.sign_and_add_vkey_signature(platform.key);
    try {
      const submitted: unknown = await this.chain.submitTransaction(
        tx.to_hex(),
      );
      if (submitted !== txHash)
        throw new Error('Unrecognized submission response');
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 400) {
        await this.store.advance(txHash, 'rejected');
        return { txHash, state: 'rejected' as const };
      }
      // A budget block, throttle, auth refusal or full mempool means the provider never accepted it.
      if (
        error instanceof ProviderDeferred ||
        (error instanceof HttpException && error.getStatus() === 425)
      ) {
        await this.store.release(txHash);
        return feeError('submission_unavailable', 503);
      }
      this.logger.warn(`Unknown Voting Center submission outcome: ${txHash}`);
      return { txHash, state: 'pending' as const };
    }
    await this.store.advance(txHash, 'submitted');
    return { txHash, state: 'submitted' as const };
  }

  async status(request: Request, txHash: string) {
    const identity = await this.sessions.require(request);
    const row = await this.store.find(identity, txHash);
    if (row.state === 'pending' || row.state === 'submitted') {
      try {
        const lookup = z
          .object({
            hash: z.literal(txHash),
            block: z.string().regex(/^[0-9a-f]{64}$/),
          })
          .safeParse(await this.chain.getTransaction(txHash));
        if (lookup.success) {
          await this.store.advance(txHash, 'confirmed');
          return { txHash, state: 'confirmed' as const };
        }
      } catch (error) {
        if (!(error instanceof HttpException && error.getStatus() === 404))
          throw error;
      }
    }
    return { txHash, state: row.state };
  }
}
