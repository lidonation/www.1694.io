import { HttpException, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectDataSource } from '@nestjs/typeorm';
import { Job, UnrecoverableError } from 'bullmq';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  claimSiteProfile,
  SiteClaimRejectedError,
  type SiteClaimInput,
} from '../common/site-claim';
import { DRepClaimJobData, DRepClaimJobResponse, Queues } from '../queue.types';

async function orNull<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof HttpException && error.getStatus() === 404)
      return null;
    throw error;
  }
}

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
    const account = (await orNull(
      this.chain.getStakeAddressInfo(stakeKey),
    )) as { drep_id?: string | null } | null;
    const drepId = account?.drep_id;
    if (!drepId || drepId.startsWith('drep_always_')) return null;
    const drep = (await orNull(this.chain.getDRepInfo(drepId))) as {
      active?: boolean;
      retired?: boolean;
    } | null;
    return drep?.active && !drep.retired ? drepId : null;
  }

  async process(job: Job<DRepClaimJobData, DRepClaimJobResponse>) {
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
