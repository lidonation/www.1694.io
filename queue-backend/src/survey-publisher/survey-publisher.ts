import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { blake2bHex } from 'blakejs';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import {
  assignments,
  openWithSurveys,
  type Action,
} from '../action-surveys/shared/action-survey.store';
import { OFFLINE_SURVEY_ROLES } from '../action-surveys/shared/action-surveys.contract';
import {
  batchTtl,
  definitionMetadata,
  presentation,
  signDefinitions,
} from '../action-surveys/shared/definition-transaction';
import { RESERVING_FEE_INPUTS } from '../action-surveys/shared/fee-rules';
import { listActions } from '../action-surveys/shared/gateway-action-list';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import {
  platformWallet,
  providerInputs,
} from '../action-surveys/shared/platform-wallet';
import { BatchGuard } from '../action-surveys/shared/survey-batch-guard';
import { inputRef } from '../action-surveys/shared/transaction-config';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { PresentationCids } from './presentation-cids';
import { PresentationUploader } from './presentation-uploader';

const submitted = z.object({ hash: z.string() });
// Leave room for fees, witnesses and the longest allowed presentation CIDs.
const MAX_DEFINITIONS_PER_BATCH = 20;
const chainTip = z.object({
  slot: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
  time: z.number().int().nonnegative(),
});
const epochEnd = z.object({ end_time: z.number().int().nonnegative() });

/** Why a run had nothing to send; each of these is a success. */
export type SkipReason =
  'no-wallet' | 'batch-in-flight' | 'nothing-due' | 'epoch-ending';
/** What the queue dashboard shows; `stuck` counts landed surveys the gateway does not count. */
export type PublishResult =
  Skipped | { txHash: string; surveys: number; stuck?: number };

type Skipped = { skipped: SkipReason; stuck?: number };
type Batch = {
  hash: string;
  cbor: string;
  /** Hashes of the documents the batch publishes, one per survey. */
  documents: string[];
  stuck: number;
};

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

function networkId(config: ConfigService) {
  const network = config.get<string>('CARDANO_NETWORK');
  if (network === 'mainnet') return 1;
  if (network === 'preview') return 0;
  throw new Error('CARDANO_NETWORK must be preview or mainnet');
}

/** The shared helper answers voters with a code; operators need the setting to fix. */
function publishingWallet(config: ConfigService) {
  try {
    return platformWallet(config, {
      configuredNetworkId: () => networkId(config),
    });
  } catch {
    throw new Error(
      'VOTING_CENTER_PLATFORM_PAYMENT_KEY or CARDANO_NETWORK is not valid',
    );
  }
}

/** The error and, for a gateway read, its credential-free cause. */
function failureReason(error: unknown) {
  if (error instanceof z.ZodError) return 'unexpected provider response';
  if (!(error instanceof Error)) return 'unknown error';
  return `${error.message}${error.cause ? ` (${gatewayFailureReason(error.cause)})` : ''}`;
}

/**
 * Publishes the platform's action surveys in one transaction per run, paid by
 * the platform wallet (#809). A run that could not do its work throws, so its
 * job fails; the next scheduled run is the only retry.
 */
@Injectable()
export class SurveyPublisher {
  private readonly logger = new Logger(SurveyPublisher.name);
  private readonly guard = new BatchGuard();
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly chain: BlockfrostService,
    private readonly uploader: PresentationUploader,
    private readonly cids: PresentationCids,
    private readonly surveys: GatewaySurveys,
  ) {}

  async publish(): Promise<PublishResult> {
    try {
      const { stuck, ...run } = await this.run();
      return { ...run, ...(stuck && { stuck }) };
    } catch (error) {
      const message = `Survey publication failed: ${failureReason(error)}`;
      this.logger.warn(message);
      throw new Error(message, { cause: error });
    }
  }

  private async run(): Promise<PublishResult> {
    const batch = await this.build();
    if ('skipped' in batch) return batch;
    const { hash, cbor, documents, stuck } = batch;
    if (!(await this.known(hash))) {
      if ((await this.chain.submitTransaction(cbor)) !== hash)
        throw new Error('Unexpected transaction submission result');
      this.logger.log(`Submitted survey definitions ${hash}`);
    }
    // A batch that was not accepted reuses its uploads on the next build.
    await this.cids.forget(documents);
    return { txHash: hash, surveys: documents.length, stuck };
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

  private async build(): Promise<Skipped | Batch> {
    const wallet = publishingWallet(this.config);
    if (!wallet) return { skipped: 'no-wallet' };
    const owner = wallet.keyHash.to_hex();
    const { epoch, slot } = chainTip.parse(await this.chain.getLatestBlock());
    const owned = await this.surveys.owned(owner);
    if (!owned.current) throw new Error('Gateway survey read is out of date');
    if (await this.guard.blocks(this.db, slot, owned.slot))
      return { skipped: 'batch-in-flight' };
    const { actions: listed } = await listActions(this.chain, {
      status: 'voting_open',
    });
    const open = await openWithSurveys(
      { surveys: this.surveys, owner },
      listed,
      epoch,
      // Another read could be stale, and would pay again for what it misses.
      owned.rows,
    );
    const { due, stuck } = dueDefinitions(
      open.filter(
        (a) => !a.grace_open && !a.anchor_pending && a.expiry > epoch,
      ),
    );
    if (stuck)
      this.logger.warn(
        `Survey definitions landed but are not counted for ${stuck} action(s); not republishing`,
      );
    if (!due.length) return { skipped: 'nothing-due', stuck };
    const definitions: Parameters<typeof definitionMetadata>[1] = [];
    const documents: string[] = [];
    for (const { action, extension } of due) {
      const document = presentation(action.ref);
      const documentHash = blake2bHex(document, undefined, 32);
      documents.push(documentHash);
      definitions.push({
        endEpoch: action.expiry,
        uri: `ipfs://${await this.cidOf(documentHash, document)}`,
        document,
        roles: extension ? OFFLINE_SURVEY_ROLES : undefined,
      });
    }
    const protocol: unknown = await this.chain.getEpochParameters(epoch);
    const inputs = providerInputs(
      await this.chain.getAddressUtxos(wallet.address.to_bech32()),
      wallet.address,
    );
    const latest = chainTip.parse(await this.chain.getLatestBlock());
    const ttl =
      latest.epoch === epoch
        ? batchTtl(
            latest,
            epochEnd.parse(await this.chain.getEpoch(epoch)).end_time,
          )
        : null;
    if (ttl === null) return { skipped: 'epoch-ending', stuck };
    return this.db.transaction(async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(1694, 575)');
      // Another process may have sent a batch since the check above.
      if (await this.guard.blocks(db, latest.slot, owned.slot))
        return { skipped: 'batch-in-flight', stuck };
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
        definitionMetadata(owner, definitions),
        inputs.filter((input) => !busy.has(inputRef(input.input()))),
      );
      await this.guard.hold(db, owner, signed);
      return { ...signed, documents, stuck };
    });
  }

  /** Uploads a document once, whichever pod runs next. */
  private async cidOf(hash: string, document: Buffer) {
    const kept = await this.cids.get(hash);
    if (kept) return kept;
    const cid = await this.uploader.upload(document);
    await this.cids.keep(hash, cid);
    return cid;
  }
}
