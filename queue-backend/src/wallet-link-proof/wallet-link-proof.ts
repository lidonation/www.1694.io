import { HttpException, Logger } from '@nestjs/common';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  LINK_LABEL,
  inspect,
  judge,
  scriptCredential,
  scriptTypeFor,
  type OpenChallenge,
  type Refusal,
  type TransactionDetail,
  type Verdict,
} from './proof-evidence';
import type {
  FoundAttempt,
  WalletLinkProofRepository,
} from './wallet-link-proof.repository';

type Chain = Pick<
  BlockfrostService,
  | 'getLatestBlock'
  | 'getTransaction'
  | 'getTransactionCbor'
  | 'getTransactionsByMetadataLabel'
  | 'getScriptInfo'
  | 'getScriptCbor'
>;
type Open = Awaited<ReturnType<WalletLinkProofRepository['open']>>[number];
type Evidence = NonNullable<Awaited<ReturnType<WalletLinkProof['evidence']>>>;
type Passed = Evidence & { verdict: Extract<Verdict, { found: unknown }> };
const passed = (e: Evidence): e is Passed => 'found' in e.verdict;

/** Pages of 100 read newest first; label 1694 carries only 1694.io's own proofs. */
export const SCAN_PAGES = 5;
const PAGE = 100;

const missing = (error: unknown) =>
  error instanceof HttpException && error.getStatus() === 404;

/** Strict reading of `GET /txs/{hash}`; null when any field the checks need is missing. */
export function transactionDetail(value: unknown): TransactionDetail | null {
  const v = value as Record<string, unknown> | null;
  if (
    !v ||
    typeof v.hash !== 'string' ||
    typeof v.block !== 'string' ||
    !/^[a-f0-9]{64}$/.test(v.block) ||
    !Number.isSafeInteger(v.block_height) ||
    !Number.isSafeInteger(v.block_time) ||
    (v.index !== undefined &&
      v.index !== null &&
      !Number.isSafeInteger(v.index))
  )
    return null;
  return {
    hash: v.hash,
    block: v.block,
    blockHeight: v.block_height as number,
    blockTime: new Date((v.block_time as number) * 1000),
    index: (v.index as number | null | undefined) ?? null,
    // Absent means no Plutus phase ran; false means the body was not applied.
    validContract: v.valid_contract !== false,
  };
}

export interface ProofRun {
  open: number;
  found: number;
  linked: number;
  review: number;
  refused: number;
  unfound: number;
}

/**
 * The chain watcher of spec 17 section 8.2 step 4. It only reads the chain.
 * Missing or unavailable chain evidence never establishes a link: such a
 * transaction is left as it was and read again on the next run.
 */
export class WalletLinkProof {
  private readonly logger = new Logger('WalletLinkProof');

  constructor(
    private readonly chain: Chain,
    private readonly repo: WalletLinkProofRepository,
  ) {}

  async run(
    network: 'mainnet' | 'preview',
    confirmations: number,
  ): Promise<ProofRun> {
    const result: ProofRun = {
      open: 0,
      found: 0,
      linked: 0,
      review: 0,
      refused: 0,
      unfound: 0,
    };
    const open = await this.repo.open(network);
    result.open = open.length;
    if (!open.length) return result;
    const tip = (await this.chain.getLatestBlock()) as { height?: unknown };
    if (!Number.isSafeInteger(tip?.height))
      throw new HttpException('Invalid Cardano tip', 503);
    const height = tip.height as number;
    // One challenge's unreadable evidence never holds up another's: each is
    // settled on its own, and the run fails afterwards so the job shows it.
    const errors: unknown[] = [];
    const settle = async (work: () => Promise<void>) => {
      try {
        await work();
      } catch (error) {
        errors.push(error);
      }
    };
    const pending = open.filter((row) => row.state === 'pending');
    if (pending.length)
      await settle(async () => {
        const candidates = await this.scan(
          new Set(pending.map((r) => r.nonce)),
        );
        for (const attempt of pending) {
          const hashes = candidates.get(attempt.nonce);
          if (hashes?.length)
            await settle(() =>
              this.answer(attempt, hashes, height, confirmations, result),
            );
        }
      });
    for (const attempt of open.filter((row) => row.state === 'found'))
      await settle(() => this.recheck(attempt, height, confirmations, result));
    if (errors.length === 1) throw errors[0];
    if (errors.length)
      throw new AggregateError(
        errors,
        `${errors.length} wallet-link challenges could not be read`,
      );
    return result;
  }

  /** Transactions under label 1694 whose map names an open challenge's nonce. */
  private async scan(nonces: Set<string>) {
    const found = new Map<string, string[]>();
    for (let page = 1; page <= SCAN_PAGES; page++) {
      const rows = await this.chain.getTransactionsByMetadataLabel(
        LINK_LABEL,
        page,
        PAGE,
      );
      for (const row of rows) {
        const meta = row?.json_metadata as { nonce?: unknown } | null;
        // The DRep claim proof writes a text value under this label: never a candidate.
        if (
          !meta ||
          typeof meta !== 'object' ||
          typeof meta.nonce !== 'string' ||
          !nonces.has(meta.nonce) ||
          typeof row.tx_hash !== 'string' ||
          !/^[a-f0-9]{64}$/.test(row.tx_hash)
        )
          continue;
        const list = found.get(meta.nonce) ?? [];
        if (!list.includes(row.tx_hash)) list.push(row.tx_hash);
        found.set(meta.nonce, list);
      }
      if (rows.length < PAGE) break;
    }
    return found;
  }

  private async detail(hash: string) {
    try {
      return transactionDetail(await this.chain.getTransaction(hash));
    } catch (error) {
      if (missing(error)) return 'missing' as const;
      throw error;
    }
  }

  /** What the transaction shows for this challenge; null when the evidence is not all there. */
  private async evidence(attempt: OpenChallenge, hash: string) {
    const scriptHash = scriptCredential(attempt.stakeAddress, attempt.network);
    if (!scriptHash) return null;
    const detail = await this.detail(hash);
    if (!detail || detail === 'missing' || detail.hash !== hash) return null;
    let cbor: unknown = null;
    try {
      cbor = (await this.chain.getTransactionCbor(hash))?.cbor;
    } catch (error) {
      // A gateway without this transaction's CBOR is missing evidence: nothing is decided.
      if (!missing(error)) throw error;
    }
    if (typeof cbor !== 'string' || !/^([a-f0-9]{2})+$/.test(cbor)) return null;
    const inspection = inspect(cbor, hash, scriptHash);
    if (!inspection) return null;
    let info: { type?: string; serialised_size?: number | null } | null = null;
    if (!inspection.nativeWitness && attempt.addressKind !== 'native_script') {
      try {
        info = await this.chain.getScriptInfo(scriptHash);
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
    const scriptType = scriptTypeFor(
      attempt.addressKind,
      inspection,
      info?.type ?? null,
    );
    return {
      detail,
      inspection,
      scriptHash,
      scriptType,
      scriptSize: Number.isSafeInteger(info?.serialised_size)
        ? info?.serialised_size
        : null,
      verdict: judge(attempt, detail, inspection, scriptType),
    };
  }

  private async answer(
    attempt: Open,
    hashes: string[],
    height: number,
    confirmations: number,
    result: ProofRun,
  ) {
    const seen: Evidence[] = [];
    for (const hash of hashes) {
      const evidence = await this.evidence(attempt, hash);
      if (evidence) seen.push(evidence);
    }
    // The earliest that passes; otherwise the newest refusal says why.
    const ok = seen
      .filter(passed)
      .sort((a, b) => a.detail.blockHeight - b.detail.blockHeight)[0];
    if (!ok) {
      const refused = seen.find((e) => 'refused' in e.verdict);
      if (refused && 'refused' in refused.verdict) {
        if (
          await this.repo.refuse(attempt.id, refused.verdict.refused, 'pending')
        ) {
          result.refused++;
          this.log(
            'refused',
            attempt,
            refused.detail.hash,
            refused.verdict.refused,
          );
        }
      }
      return;
    }
    const scriptType = ok.verdict.found.scriptType;
    let scriptCbor: string | null = null;
    if (scriptType !== 'timelock') {
      // The reviewer reads the script as it is on chain; without it nothing moves.
      let cbor: unknown = null;
      try {
        cbor = (await this.chain.getScriptCbor(ok.scriptHash))?.cbor;
      } catch (error) {
        if (!missing(error)) throw error;
      }
      if (typeof cbor !== 'string' || !/^([a-f0-9]{2})+$/.test(cbor)) return;
      scriptCbor = cbor;
    }
    const depth = Math.max(0, height - ok.detail.blockHeight);
    const stored = await this.repo.found(attempt.id, {
      detail: ok.detail,
      kind: ok.verdict.found.kind,
      scriptHash: ok.scriptHash,
      scriptType,
      scriptSize: ok.scriptSize,
      scriptCbor,
      metadata: ok.inspection.metadata,
      depth,
    });
    if (!stored) return;
    result.found++;
    this.log('found', attempt, ok.detail.hash, ok.verdict.found.kind);
    await this.settle(
      {
        ...attempt,
        txHash: ok.detail.hash,
        blockHash: ok.detail.block,
        blockHeight: ok.detail.blockHeight,
        scriptType,
      },
      depth,
      confirmations,
      result,
    );
  }

  /** A found transaction is read again until it is deep enough, or it is gone. */
  private async recheck(
    attempt: Open,
    height: number,
    confirmations: number,
    result: ProofRun,
  ) {
    if (!attempt.txHash || !attempt.blockHash || attempt.blockHeight === null)
      return;
    const detail = await this.detail(attempt.txHash);
    if (detail === null) return;
    if (detail === 'missing') {
      const live = attempt.expiresAt.getTime() > Date.now();
      const changed = live
        ? await this.repo.unfind(attempt.id)
        : await this.repo.refuse(attempt.id, 'rolled_back', 'found');
      if (changed) {
        result.unfound++;
        this.log(
          live ? 'unfound' : 'refused',
          attempt,
          attempt.txHash,
          'rolled_back',
        );
      }
      return;
    }
    let blockHeight = attempt.blockHeight;
    if (detail.block !== attempt.blockHash) {
      // Included again in another block: the window and the depth count from there.
      const window: Refusal | null =
        detail.blockTime.getTime() < attempt.issuedAt.getTime()
          ? 'before_challenge'
          : detail.blockTime.getTime() > attempt.expiresAt.getTime()
            ? 'after_expiry'
            : null;
      if (window) {
        if (await this.repo.refuse(attempt.id, window, 'found')) {
          result.refused++;
          this.log('refused', attempt, attempt.txHash, window);
        }
        return;
      }
      await this.repo.moved(attempt.id, detail);
      blockHeight = detail.blockHeight;
    }
    await this.settle(
      {
        ...attempt,
        txHash: attempt.txHash,
        blockHash: detail.block,
        blockHeight,
        scriptType: attempt.scriptType,
      },
      Math.max(0, height - blockHeight),
      confirmations,
      result,
    );
  }

  private async settle(
    attempt: FoundAttempt,
    depth: number,
    confirmations: number,
    result: ProofRun,
  ) {
    if (depth < confirmations) {
      await this.repo.depth(attempt.id, depth);
      return;
    }
    if (attempt.scriptType === 'timelock') {
      const linkId = await this.repo.link(attempt, depth);
      if (linkId) {
        result.linked++;
        this.log('linked', attempt, attempt.txHash, linkId);
      }
    } else if (await this.repo.toReview(attempt.id, depth)) {
      result.review++;
      this.log('review', attempt, attempt.txHash, attempt.scriptType);
    }
  }

  private log(
    event: string,
    attempt: OpenChallenge,
    txHash: string,
    detail: string,
  ) {
    this.logger.log(
      JSON.stringify({
        action: `entity_wallet_link_transaction_${event}`,
        challengeId: attempt.id,
        entityId: attempt.entityId,
        governanceAction: attempt.actionRef,
        txHash,
        detail,
      }),
    );
  }
}
