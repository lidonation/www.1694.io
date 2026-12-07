import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectDataSource } from '@nestjs/typeorm';
import { Job, UnrecoverableError } from 'bullmq';
import { DataSource } from 'typeorm';
import {
  BlockfrostService,
  nullIfNotFound,
} from '../blockfrost/blockfrost.service';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { delayBatch } from '../blockfrost/sync-run';
import {
  claimSiteProfile,
  SiteClaimRejectedError,
  type SiteClaimInput,
} from '../common/site-claim';
import { DRepClaimJobData, DRepClaimJobResponse, Queues } from '../queue.types';

@Processor(Queues.DREP_CLAIM, { concurrency: 10 })
export class DrepClaimWorker extends WorkerHost {
  private readonly logger = new Logger(DrepClaimWorker.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly chain: BlockfrostService,
  ) {
    super();
  }

  /** The active DRep the stake address delegates to, read from the gateway. */
  private async activeDrep(stakeKey: string): Promise<string | null> {
    const account = (await nullIfNotFound(
      this.chain.getStakeAddressInfo(stakeKey),
    )) as { drep_id?: string | null } | null;
    const drepId = account?.drep_id;
    if (!drepId || drepId.startsWith('drep_always_')) return null;
    const drep = (await nullIfNotFound(this.chain.getDRepInfo(drepId))) as {
      active?: boolean;
      retired?: boolean;
    } | null;
    return drep?.active && !drep.retired ? drepId : null;
  }

  async process(
    job: Job<DRepClaimJobData, DRepClaimJobResponse>,
    token?: string,
  ): Promise<DRepClaimJobResponse> {
    const { stakeKey, signature, signatureKey } = job.data;
    try {
      const drepId = await this.activeDrep(stakeKey);
      if (!drepId)
        return {
          success: true,
          message: `No active DRep for ${stakeKey}`,
          isRegistered: false,
        };
      const { insertedDrep, insertedSig } = await this.registerDrep({
        voter_id: drepId,
        drep_bech32: drepId,
        stake_addr: stakeKey,
        signatures: [{ key: signatureKey, signature, type: 'drep' }],
      });
      return {
        success: true,
        message: 'DRep claimed',
        isRegistered: true,
        stakeKey,
        view: insertedSig.drep_bech32,
        drepId: insertedDrep.id,
      };
    } catch (error) {
      // A throttled, over-quota or unreachable gateway waits for its retry time
      // instead of spending the job's attempts back to back.
      if (error instanceof ProviderDeferred)
        return delayBatch(job, token, error);
      this.logger.error(
        `Job ${job.id} failed: ${error instanceof Error ? error.message : error}`,
      );
      // A rejected proof or another owner's claim fails the same way on every retry.
      if (error instanceof SiteClaimRejectedError)
        throw new UnrecoverableError(error.message);
      throw error;
    }
  }

  async registerDrep(input: SiteClaimInput) {
    const result = await claimSiteProfile(this.db, input);
    return {
      insertedDrep: { id: result.profileId },
      insertedSig: result.signature,
      isUpdate: !result.created,
    };
  }
}
