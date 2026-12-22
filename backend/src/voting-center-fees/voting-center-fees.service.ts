import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { z } from 'zod';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import {
  votingCenterRoleSchema,
  type GovernanceIdentity,
  type VotingCenterRole,
} from '../auth/governance-session.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { paymentKeyHash } from '../auth/payment-credential';
import { committeeHotKey, poolKey } from '../auth/role-credential';
import {
  ADDRESS_UTXO_PAGE_SIZE,
  BlockfrostService,
} from '../blockfrost/blockfrost.service';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { FeeStore, type HeldPurpose } from './fee-store';
import {
  BATCH_TX_SIZE_MARGIN,
  buildFeeTransaction,
  inputRef,
  paymentAddress,
  transactionInputRefs,
  verifyWalletWitnesses,
} from './fee-transaction';
import {
  feeChoiceSchema,
  feeError,
  MIN_DONATION,
  SPONSORED_LIMIT,
} from './fees.contract';
import type { FeeDraft, FeeSubmission, VotingIntent } from './fees.contract';

import { platformWallet, providerInputs } from './platform-wallet';

const TTL_SLOTS = 300;
// Slots past a draft's TTL before a provider 404 is read as "never landed".
const EXPIRY_GRACE_SLOTS = 120;
// Bounds the chain lookups one build can spend verifying a large wallet address.
const WALLET_UTXO_PAGES = 10;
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

  private async tip() {
    const parsed = z
      .object({
        slot: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER - TTL_SLOTS),
        time: z.number().int().nonnegative().optional(),
      })
      .safeParse(await this.chain.getLatestBlock());
    if (!parsed.success) return feeError('chain_unavailable', 503);
    return parsed.data;
  }

  private async slot() {
    return (await this.tip()).slot;
  }

  async sponsorship(request: Request, role: VotingCenterRole) {
    const identity = await this.sessions.require(request, role);
    const used = await this.store.quota(identity);
    return {
      used: Math.min(used, SPONSORED_LIMIT),
      limit: SPONSORED_LIMIT,
      available:
        used < SPONSORED_LIMIT && !!platformWallet(this.config, this.network),
    };
  }

  /** Called by Voting Center action services with server-authored metadata/votes. */
  async build(
    request: Request,
    intent: VotingIntent,
    rawChoice: unknown,
  ): Promise<FeeDraft> {
    const { measure, save } = await this.prepareBuild(
      request,
      votingCenterRoleSchema.parse(intent.role),
      rawChoice,
    );
    return save(measure(intent));
  }

  /**
   * One funding snapshot for all sizing trials; only a signable draft is saved.
   * `replacesHeld` treats the voter's own held drafts as free, for a pool or
   * committee plan that replaces them through `keepHeld`.
   */
  async prepareBuild(
    request: Request,
    role: VotingCenterRole,
    rawChoice: unknown,
    batch = false,
    replacesHeld = false,
  ) {
    const identity = await this.sessions.require(request, role);
    return this.prepareForIdentity(identity, rawChoice, batch, replacesHeld);
  }

  async offlineVoteFunding(address: string) {
    let parsed: C.Address;
    try {
      parsed = C.Address.from_bech32(address);
    } catch {
      return feeError('invalid_payment_address');
    }
    paymentAddress(parsed, this.network.configuredNetworkId());
    const changeAddress = parsed.to_bech32();
    if (address.toLowerCase() !== changeAddress)
      return feeError('invalid_payment_address');
    const inputs = new Map<string, string>();
    for await (const input of this.confirmedInputs(parsed)) {
      inputs.set(inputRef(input.input()), input.to_hex());
      if (inputs.size === 100) break;
    }
    if (!inputs.size) return feeError('wallet_funding_insufficient', 409);
    return {
      mode: 'self-pay' as const,
      wallet: { changeAddress, utxos: [...inputs.values()] },
    };
  }

  async prepareSurveyBuild(
    request: Request,
    rawChoice: unknown,
    batch = false,
    replacesHeld = false,
  ) {
    const identity = await this.sessions.requireSurvey(request);
    return this.prepareForIdentity(
      identity,
      rawChoice,
      batch,
      replacesHeld,
      true,
    );
  }

  private async prepareForIdentity(
    identity: GovernanceIdentity,
    rawChoice: unknown,
    batch: boolean,
    replacesHeld: boolean,
    survey = false,
  ) {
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
    if (survey && sponsored)
      await this.sessions.requireSurveySponsorship(identity);
    const remaining = sponsored
      ? Math.max(0, SPONSORED_LIMIT - (await this.store.quota(identity)))
      : undefined;
    if (remaining === 0) return feeError('sponsorship_limit_reached', 409);
    const platform =
      sponsored || donation !== undefined
        ? platformWallet(this.config, this.network)
        : undefined;
    if ((sponsored || donation !== undefined) && !platform)
      return feeError('sponsorship_unavailable', 409);
    const network = this.network.configuredNetworkId();
    const signer = governanceSigner(identity);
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

    const [tip, protocol] = await Promise.all([
      this.tip(),
      this.chain.getEpochParameters() as Promise<unknown>,
    ]);
    const { slot } = tip;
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
        replacesHeld ? identity : undefined,
      );
      platformInputs = platformInputs.filter(
        (input) => !reserved.has(inputRef(input.input())),
      );
    }
    /** `ttl` replaces the wallet-signing window for offline signing. */
    const measure = (
      intent: VotingIntent,
      options?: {
        ttl?: number;
        excluded?: ReadonlySet<string>;
        change?: C.TransactionUnspentOutput;
      },
    ) =>
      buildFeeTransaction({
        mode,
        donation,
        walletAddress,
        walletInputs:
          walletInputs &&
          (options?.change ? [...walletInputs, options.change] : walletInputs),
        platformAddress: platform?.address,
        platformInputs,
        signer,
        intent,
        ttl: options?.ttl ?? ttl,
        protocol,
        sizeMargin: batch ? BATCH_TX_SIZE_MARGIN : undefined,
        exclude: options?.excluded,
      });
    const checkFunding = async (
      draft: ReturnType<typeof measure>,
      change?: C.TransactionUnspentOutput,
    ) => {
      if (walletInputs) await this.verifyFunding(draft, walletInputs, change);
    };
    const save = async (
      draft: ReturnType<typeof measure>,
      change?: C.TransactionUnspentOutput,
    ): Promise<FeeDraft> => {
      await checkFunding(draft, change);
      await this.store.save(
        identity,
        draft,
        slot,
        draft.ttl,
        sponsored ? platform?.keyHash.to_hex() : undefined,
      );
      const { txHash, unsignedTx, feeLovelace } = draft;
      return { txHash, unsignedTx, feeLovelace, mode };
    };
    /** Keeps a whole pool or committee plan in place of the voter's earlier one, or nothing. */
    const keepHeld = async (
      drafts: ReturnType<typeof measure>[],
      replace = true,
      purpose?: HeldPurpose,
    ) => {
      const held = drafts.map(({ offlineSigner, ...draft }) =>
        offlineSigner
          ? { ...draft, offlineSigner }
          : feeError('invalid_voting_intent'),
      );
      if (walletInputs)
        for (const draft of held) await this.verifyFunding(draft, walletInputs);
      return this.store.replaceHeld(
        identity,
        held,
        slot,
        sponsored ? platform?.keyHash.to_hex() : undefined,
        replace,
        purpose,
      );
    };
    return {
      identity,
      protocol,
      checkFunding,
      measure,
      save,
      keepHeld,
      remaining,
      tip,
      walletAddress,
    };
  }

  /** The chain tip as slot and block time, for a transaction's time left. */
  async currentTip(): Promise<{ slot: number; time: number }> {
    const { slot, time } = await this.tip();
    if (time === undefined) return feeError('chain_unavailable', 503);
    return { slot, time };
  }

  heldDrafts(identity: GovernanceIdentity, slot: number) {
    return this.store.held(identity, slot);
  }

  heldDraft(identity: GovernanceIdentity, txHash: string) {
    return this.store.find(identity, txHash);
  }

  resumableRoleBatches(identity: GovernanceIdentity, slot: number) {
    return this.store.resumableRoleBatches(identity, slot);
  }

  roleBatch(identity: GovernanceIdentity, batchId: string) {
    return this.store.roleBatch(identity, batchId);
  }

  keepOfflineWitness(
    identity: GovernanceIdentity,
    txHash: string,
    witness: string,
  ) {
    return this.store.keepWitness(identity, txHash, witness);
  }

  keepWalletWitness(
    identity: GovernanceIdentity,
    txHash: string,
    witness: string,
  ) {
    return this.store.keepWalletWitness(identity, txHash, witness);
  }

  private async verifyFunding(
    draft: FeeDraft & { feeInputs: string[] },
    candidates: C.TransactionUnspentOutput[],
    change?: C.TransactionUnspentOutput,
  ) {
    const required = new Set(
      transactionInputRefs(C.FixedTransaction.from_hex(draft.unsignedTx)),
    );
    for (const ref of draft.feeInputs) required.delete(ref);
    // Only the server-built predecessor can supply an unconfirmed change input.
    if (change) required.delete(inputRef(change.input()));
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
    for await (const input of this.confirmedInputs(address)) {
      const ref = inputRef(input.input());
      if (wanted.has(ref))
        confirmed.set(ref, input.output().amount().coin().to_str());
      if (confirmed.size === wanted.size) break;
    }
    return confirmed;
  }

  private async *confirmedInputs(address: C.Address) {
    for (let page = 1; page <= WALLET_UTXO_PAGES; page++) {
      let raw: unknown;
      try {
        raw = await this.chain.getAddressUtxos(address.to_bech32(), page);
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() === 404) break;
        throw error;
      }
      yield* providerInputs(raw, address);
      if (Array.isArray(raw) && raw.length < ADDRESS_UTXO_PAGE_SIZE) break;
    }
  }

  async submit(request: Request, form: FeeSubmission) {
    const identity = await this.sessions.requireFeeSettlement(
      request,
      form.txHash,
    );
    return this.send(identity, form.txHash, form.walletCbor);
  }

  /**
   * Sends a kept draft once it carries every signature: the wallet's for its
   * own inputs and, for a pool or committee vote, the offline witness kept
   * on 1694.io. The caller has already re-checked the session.
   */
  async send(
    identity: GovernanceIdentity,
    txHash: string,
    walletCbor?: string,
    roleBatch?: { id: string; hashes: readonly string[] },
  ) {
    const row = await this.store.find(identity, txHash);
    if (row.state !== 'draft') return { txHash, state: row.state };
    const tx = C.FixedTransaction.from_hex(row.unsigned_tx);
    if (tx.transaction_hash().to_hex() !== txHash)
      return feeError('transaction_body_changed');
    if (row.offline_signer && !row.offline_witness)
      return feeError('role_signature_required', 409);
    if (
      row.offline_signer &&
      (!roleBatch || row.role_batch_id !== roleBatch.id)
    )
      return feeError('role_vote_batch_required', 409);
    const paymentWitness = row.offline_signer ? row.wallet_witness : walletCbor;
    if (
      row.wallet_signers.length ||
      (paymentWitness !== undefined && paymentWitness !== null)
    ) {
      if (!paymentWitness) return feeError('invalid_wallet_witness', 409);
      for (const witness of verifyWalletWitnesses(
        tx,
        row.wallet_signers,
        paymentWitness,
      ))
        tx.add_vkey_witness(witness);
    }
    if (row.offline_witness)
      tx.add_vkey_witness(C.Vkeywitness.from_hex(row.offline_witness));
    const platform =
      row.mode === 'sponsored'
        ? platformWallet(this.config, this.network)
        : undefined;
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
      roleBatch,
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
        this.logger.warn(
          `Voting Center submission deferred: ${txHash} status=${error.getStatus()}`,
        );
        return feeError('submission_unavailable', 503);
      }
      this.logger.warn(`Unknown Voting Center submission outcome: ${txHash}`);
      return { txHash, state: 'pending' as const };
    }
    await this.store.advance(txHash, 'submitted');
    return { txHash, state: 'submitted' as const };
  }

  async status(request: Request, txHash: string) {
    const identity = await this.sessions.requireFeeSettlement(request, txHash);
    const row = await this.store.find(identity, txHash);
    if (
      row.state === 'pending' ||
      row.state === 'submitted' ||
      row.state === 'confirmed'
    ) {
      try {
        const lookup = z
          .object({
            hash: z.literal(txHash),
            block: z.string().regex(/^[0-9a-f]{64}$/),
            block_height: z
              .number()
              .int()
              .nonnegative()
              .optional()
              .catch(undefined),
            block_time: z
              .number()
              .int()
              .nonnegative()
              .max(8_640_000_000_000)
              .optional()
              .catch(undefined),
            fees: z
              .string()
              .regex(/^\d{1,20}$/)
              .optional()
              .catch(undefined),
          })
          .safeParse(await this.chain.getTransaction(txHash));
        if (lookup.success) {
          if (row.state !== 'confirmed')
            await this.store.confirm(txHash, {
              at:
                lookup.data.block_time === undefined
                  ? new Date()
                  : new Date(lookup.data.block_time * 1000),
              feeLovelace: lookup.data.fees,
            });
          return {
            txHash,
            state: 'confirmed' as const,
            block: {
              hash: lookup.data.block,
              height: lookup.data.block_height,
            },
          };
        }
      } catch (error) {
        if (row.state === 'confirmed') return { txHash, state: row.state };
        if (!(error instanceof HttpException && error.getStatus() === 404))
          throw error;
        // A provider 404 after the ledger TTL and an indexer grace period is
        // different from a transport error or a transaction the node refused.
        if (
          (await this.slot()) >
          Number(row.expires_slot) + EXPIRY_GRACE_SLOTS
        ) {
          if (await this.store.expire(txHash))
            return { txHash, state: 'expired' as const };
          return {
            txHash,
            state: (await this.store.find(identity, txHash)).state,
          };
        }
      }
    }
    return { txHash, state: row.state };
  }
}

/** The key the ledger requires for this role's vote or survey answer. */
export function governanceSigner(
  identity: GovernanceIdentity,
): C.Ed25519KeyHash | undefined {
  try {
    if (identity.role === 'drep')
      return C.DRep.from_bech32(identity.credential).to_key_hash();
    if (identity.role === 'keyholder')
      return paymentKeyHash(C.Address.from_bech32(identity.credential));
    if (identity.role === 'delegator' || identity.role === 'stakeholder')
      return C.RewardAddress.from_address(
        C.Address.from_bech32(identity.credential),
      )
        ?.payment_cred()
        .to_keyhash();
    const key =
      identity.role === 'spo'
        ? poolKey(identity.credential)
        : committeeHotKey(identity.credential);
    return key && !key.script ? C.Ed25519KeyHash.from_hex(key.hash) : undefined;
  } catch {
    return undefined;
  }
}
