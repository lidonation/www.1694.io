import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { IpfsService } from '../ipfs/ipfs.service';
import { inputRef } from '../voting-center-fees/fee-transaction';
import { RESERVING_FEE_INPUTS } from '../voting-center-fees/fees.contract';
import { PlatformInputLocks } from '../voting-center-fees/platform-input-locks';
import {
  platformWallet,
  providerInputs,
} from '../voting-center-fees/platform-wallet';
import { assignments, type Action } from './action-survey.store';
import { OFFLINE_SURVEY_ROLES } from './action-surveys.contract';
import { ActionSurveysService, chainTip } from './action-surveys.service';
import {
  definitionMetadata,
  presentation,
  signDefinitions,
} from './definition-transaction';
import { GatewaySurveys } from './gateway-surveys';

const TTL = 300;
const submitted = z.object({ hash: z.string() });
// Leave room for fees, witnesses and the longest allowed presentation CIDs.
const MAX_DEFINITIONS_PER_BATCH = 20;
const timedTip = chainTip.extend({ time: z.number().int().nonnegative() });
const epochEnd = z.object({ end_time: z.number().int().nonnegative() });

/**
 * CIP-179 rejects a definition whose end epoch is not after its inclusion epoch, so a batch
 * built for epoch N must not be valid in epoch N + 1. One slot is one second since Shelley.
 */
export function batchTtl(
  tip: { slot: number; time: number },
  epochEndsAt: number,
) {
  const ttl = Math.min(tip.slot + TTL, tip.slot + (epochEndsAt - tip.time) - 1);
  return ttl > tip.slot ? ttl : null;
}

/**
 * Keeps one batch in flight without storing it: a batch has landed or can no
 * longer land once the tip is past its TTL, and is visible once the gateway's
 * survey read is too. A new process assumes a batch from the last one.
 */
export class BatchGuard {
  private ttl?: number;

  blocks(tipSlot: number, readSlot: number) {
    this.ttl ??= tipSlot + TTL;
    return tipSlot <= this.ttl || readSlot <= this.ttl;
  }

  submitted(ttl: number) {
    this.ttl = ttl;
  }
}

/** Definitions still owed to `actions`; `stuck` counts landed ones the gateway does not count. */
export function dueDefinitions(actions: Action[]) {
  const selected = assignments(actions);
  let stuck = 0;
  const due = actions.flatMap((action, i) => {
    const { stakeholder, spo, committee } = selected[i];
    const roles = action.platform?.roles;
    if (roles && !OFFLINE_SURVEY_ROLES.some((role) => roles.includes(role))) {
      if (!action.extension_published) return [{ action, extension: true }];
      if (!action.extension) stuck++;
      return [];
    }
    if (stakeholder && spo && committee) return [];
    if (action.published) {
      if (!action.platform) stuck++;
      return [];
    }
    return [{ action, extension: false }];
  });
  return { due: due.slice(0, MAX_DEFINITIONS_PER_BATCH), stuck };
}

@Injectable()
export class SurveyPublisher {
  private readonly logger = new Logger(SurveyPublisher.name);
  // Presentation bytes are deterministic per action: upload once, not on every deferred run.
  private readonly cids = new Map<string, string>();
  private readonly guard = new BatchGuard();
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly network: CardanoSignerService,
    private readonly chain: BlockfrostService,
    private readonly ipfs: IpfsService,
    private readonly actionSurveys: ActionSurveysService,
    private readonly surveys: GatewaySurveys,
    private readonly locks: PlatformInputLocks,
  ) {}

  @Cron('0 */5 * * * *', { waitForCompletion: true })
  async publish() {
    if (this.config.get('VOTING_CENTER_SURVEY_PUBLISH_ENABLED') !== 'true')
      return;
    try {
      const signed = await this.build();
      if (!signed) return;
      if (!(await this.known(signed.hash))) {
        if ((await this.chain.submitTransaction(signed.cbor)) !== signed.hash)
          throw new Error('Unexpected transaction submission result');
        this.logger.log(`Submitted survey definitions ${signed.hash}`);
      }
      // A batch that did not reach the chain reuses its uploads on the next build.
      for (const ref of signed.refs) this.cids.delete(ref);
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      this.logger.warn(
        `Survey publication deferred: ${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'}${cause ? ` (${gatewayFailureReason(cause)})` : ''}`,
      );
    }
  }

  private async known(hash: string) {
    try {
      const known: unknown = await this.chain.getTransaction(hash);
      if (submitted.safeParse(known).data?.hash === hash) return true;
      throw new Error('Unexpected transaction lookup result');
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 404)
        return false;
      throw error;
    }
  }

  private async build() {
    const wallet = platformWallet(this.config, this.network);
    if (!wallet) throw new Error('Platform wallet is not configured');
    const { epoch, slot } = chainTip.parse(await this.chain.getLatestBlock());
    const owned = await this.surveys.owned(wallet.keyHash.to_hex());
    if (!owned.current || this.guard.blocks(slot, owned.slot)) return null;
    const actions = (await this.actionSurveys.open(epoch)).filter(
      (a) => !a.grace_open && !a.anchor_pending && a.expiry > epoch,
    );
    const { due, stuck } = dueDefinitions(actions);
    if (stuck)
      this.logger.warn(
        `Survey definitions landed but are not counted for ${stuck} action(s); not republishing`,
      );
    if (!due.length) return null;
    const definitions: Parameters<typeof definitionMetadata>[1] = [];
    for (const { action, extension } of due) {
      const document = presentation(action.ref);
      let cid = this.cids.get(action.ref);
      if (!cid) {
        ({ ipfs_hash: cid } = await this.ipfs.uploadAttachmentToIPFS(document));
        if (!/^[a-zA-Z0-9]{32,100}$/.test(cid))
          throw new Error('Invalid presentation CID');
        this.cids.set(action.ref, cid);
      }
      definitions.push({
        endEpoch: action.expiry,
        uri: `ipfs://${cid}`,
        document,
        roles: extension ? OFFLINE_SURVEY_ROLES : undefined,
      });
    }
    const protocol: unknown = await this.chain.getEpochParameters(epoch);
    const inputs = providerInputs(
      await this.chain.getAddressUtxos(wallet.address.to_bech32()),
      wallet.address,
    );
    const latest = timedTip.parse(await this.chain.getLatestBlock());
    if (latest.epoch !== epoch) return null;
    const ttl = batchTtl(
      latest,
      epochEnd.parse(await this.chain.getEpoch(epoch)).end_time,
    );
    if (ttl === null) return null;
    return this.db.transaction(async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(1694, 575)');
      const reserved: { fee_inputs: string[] }[] = await db.query(
        `SELECT fee_inputs FROM voting_center_fee_transaction
        WHERE ${RESERVING_FEE_INPUTS} AND expires_slot >= $1 AND fee_inputs && $2::text[]`,
        [latest.slot, inputs.map((input) => inputRef(input.input()))],
      );
      const busy = new Set(reserved.flatMap((r) => r.fee_inputs));
      const signed = signDefinitions(
        wallet,
        protocol,
        ttl,
        definitionMetadata(wallet.keyHash.to_hex(), definitions),
        inputs.filter((input) => !busy.has(inputRef(input.input()))),
      );
      // Held before fee sponsorship can take lock 575 again; released only by expiry.
      this.locks.hold(signed.inputs, signed.ttl);
      this.guard.submitted(signed.ttl);
      return { ...signed, refs: due.map(({ action }) => action.ref) };
    });
  }
}
