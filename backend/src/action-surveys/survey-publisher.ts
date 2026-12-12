import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayActions } from '../governance/gateway-actions';
import { IpfsService } from '../ipfs/ipfs.service';
import {
  platformWallet,
  providerInputs,
} from '../voting-center-fees/platform-wallet';
import { inputRef } from '../voting-center-fees/fee-transaction';
import { RESERVING_FEE_INPUTS } from '../voting-center-fees/fees.contract';
import { activeActions, assignments } from './action-survey.store';
import {
  LOCK_ACTION_SURVEYS,
  OFFLINE_SURVEY_ROLES,
} from './action-surveys.contract';
import { chainTip } from './action-surveys.service';
import {
  definitionMetadata,
  presentation,
  signDefinitions,
} from './definition-transaction';

const TTL = 300;
const submitted = z.object({ hash: z.string() });
const MAX_INDEX_LAG = 1200;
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

@Injectable()
export class SurveyPublisher {
  private readonly logger = new Logger(SurveyPublisher.name);
  // Presentation bytes are deterministic per action: upload once, not on every deferred run.
  private readonly cids = new Map<string, string>();
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly network: CardanoSignerService,
    private readonly chain: BlockfrostService,
    private readonly ipfs: IpfsService,
    private readonly gateway: GatewayActions,
  ) {}

  @Cron('0 * * * * *', { waitForCompletion: true })
  async publish() {
    if (this.config.get('VOTING_CENTER_SURVEY_PUBLISH_ENABLED') !== 'true')
      return;
    try {
      const tip = chainTip.parse(await this.chain.getLatestBlock());
      const envelope = await this.stage(tip);
      if (!envelope) return;
      try {
        const known: unknown = await this.chain.getTransaction(
          envelope.tx_hash,
        );
        if (submitted.safeParse(known).data?.hash === envelope.tx_hash) return;
        throw new Error('Unexpected transaction lookup result');
      } catch (error) {
        if (!(error instanceof HttpException && error.getStatus() === 404))
          throw error;
      }
      if (
        (await this.chain.submitTransaction(envelope.signed_tx)) !==
        envelope.tx_hash
      )
        throw new Error('Unexpected transaction submission result');
      this.logger.log(`Submitted survey definitions ${envelope.tx_hash}`);
    } catch (error) {
      this.logger.warn(
        `Survey publication deferred: ${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'}`,
      );
    }
  }

  private async stage({ slot, epoch }: { slot: number; epoch: number }) {
    return this.db.transaction(async (db) => {
      await db.query(LOCK_ACTION_SURVEYS);
      const [cursor]: { slot: string }[] = await db.query(
        'SELECT slot FROM cip179_index_state WHERE id = 1',
      );
      if (!cursor || slot - Number(cursor.slot) > MAX_INDEX_LAG) return null;
      const [pending]: {
        tx_hash: string;
        signed_tx: string;
        expires_slot: string;
      }[] = await db.query(
        `
        SELECT b.tx_hash, b.signed_tx, b.expires_slot FROM voting_center_survey_batch b
        WHERE b.expires_slot >= $1 AND NOT EXISTS (
          SELECT 1 FROM cip179_payloads p WHERE p.tx_hash = b.tx_hash AND p.label = 17)
        ORDER BY b.expires_slot LIMIT 1`,
        [cursor.slot],
      );
      // Retry the same signed bytes. A lagging index is not evidence that a replacement is safe.
      if (pending) return Number(pending.expires_slot) > slot ? pending : null;
      // A gateway outage must defer the paid batch, not read as "no CIP-179 link declared".
      const actions = (
        await activeActions(db, this.gateway, epoch, undefined, {
          strictAnchors: true,
        })
      ).filter((a) => !a.grace_open && !a.anchor_pending && a.expiry > epoch);
      const selected = await assignments(db, actions);
      let stuck = 0;
      const due = actions
        .flatMap((action, i) => {
          const { stakeholder, spo, committee } = selected[i];
          if (
            action.platform_roles &&
            !OFFLINE_SURVEY_ROLES.some((role) =>
              action.platform_roles.includes(role),
            )
          ) {
            if (!action.extension_published)
              return [{ action, extension: true }];
            if (!action.extension_hash) stuck++;
            return [];
          }
          if (stakeholder && spo && committee) return [];
          if (action.published) {
            if (!action.platform_hash) stuck++;
            return [];
          }
          return [{ action, extension: false }];
        })
        .slice(0, MAX_DEFINITIONS_PER_BATCH);
      if (stuck)
        this.logger.warn(
          `Survey definitions landed but are not counted for ${stuck} action(s); not republishing`,
        );
      if (!due.length) return null;
      const wallet = platformWallet(this.config, this.network);
      if (!wallet) throw new Error('Platform wallet is not configured');
      const definitions: Parameters<typeof definitionMetadata>[1] = [];
      for (const { action, extension } of due) {
        const document = presentation(action.ref);
        let cid = this.cids.get(action.ref);
        if (!cid) {
          ({ ipfs_hash: cid } =
            await this.ipfs.uploadAttachmentToIPFS(document));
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
      if (
        latest.epoch !== epoch ||
        latest.slot - Number(cursor.slot) > MAX_INDEX_LAG
      )
        return null;
      const ttl = batchTtl(
        latest,
        epochEnd.parse(await this.chain.getEpoch(epoch)).end_time,
      );
      if (ttl === null) return null;
      await db.query('SELECT pg_advisory_xact_lock(1694, 575)');
      const reserved: { fee_inputs: string[] }[] = await db.query(
        `SELECT fee_inputs FROM voting_center_fee_transaction
        WHERE ${RESERVING_FEE_INPUTS} AND expires_slot >= $1 AND fee_inputs && $2::text[]`,
        [latest.slot, inputs.map((input) => inputRef(input.input()))],
      );
      const busy = new Set(reserved.flatMap((r) => r.fee_inputs));
      const metadata = definitionMetadata(wallet.keyHash.to_hex(), definitions);
      const signed = signDefinitions(
        wallet,
        protocol,
        ttl,
        metadata,
        inputs.filter((input) => !busy.has(inputRef(input.input()))),
      );
      await db.query(
        `INSERT INTO voting_center_survey_batch (tx_hash, signed_tx, expires_slot, fee_inputs) VALUES ($1,$2,$3,$4)`,
        [signed.hash, signed.cbor, signed.ttl, signed.inputs],
      );
      await db.query(
        `INSERT INTO voting_center_survey_definition (proposal_id, tx_hash, survey_index, role_extension)
        SELECT id, $2, (i - 1)::integer, extension FROM unnest($1::text[], $3::boolean[]) WITH ORDINALITY AS batch(id, extension, i)`,
        [
          due.map(({ action }) => action.id),
          signed.hash,
          due.map(({ extension }) => extension),
        ],
      );
      for (const { action } of due) this.cids.delete(action.ref);
      return { tx_hash: signed.hash, signed_tx: signed.cbor };
    });
  }
}
