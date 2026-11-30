import { claimSiteProfile, SiteClaimRejectedError } from '../common/site-claim';
import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, UnrecoverableError } from 'bullmq';
import {
  createDrepDto,
  DRepClaimJobData,
  DRepClaimJobResponse,
  Queues,
} from '../queue.types';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Drep } from '../entities/drep.entity';

@Processor(Queues.DREP_CLAIM, { concurrency: 10 })
export class DrepClaimWorker extends WorkerHost {
  private readonly logger = new Logger(DrepClaimWorker.name);

  constructor(
    @InjectDataSource('default')
    private voltaireService: DataSource,
  ) {
    super();
  }

  async process(job: Job<DRepClaimJobData, DRepClaimJobResponse>) {
    try {
      const { stakeKey } = job.data;
      const registeredDrep = await this.voltaireService
        .getRepository(Drep)
        .createQueryBuilder('d')
        .leftJoin('drep_delegators', 'del', 'del.drepId = d.drepId')
        .where('del.stakeAddress = :stakeKey OR d.paymentAddress = :stakeKey', {
          stakeKey,
        })
        .andWhere('d.active = true AND d.retired = false')
        .getOne();

      if (!registeredDrep)
        return {
          success: true,
          message: `No active DRep for ${stakeKey}`,
          isRegistered: false,
        };

      const claimDto: DRepClaimJobResponse = {
        success: true,
        message: `Data for ${stakeKey} processed`,
        isRegistered: true,
        stakeKey,
        signature: job.data.signature,
        signatureKey: job.data.signatureKey,
        view: registeredDrep.drepId,
        retired: registeredDrep.retired,
      };

      const response = await this.autoClaimDRep(claimDto);
      if (!response.success) throw new Error('DRep claim was not completed');
      return {
        success: true,
        message: 'DRep claimed',
        isRegistered: true,
        stakeKey,
        view: response.view,
        drepId: response.drepId,
      };
    } catch (e: any) {
      this.logger.error(`Job ${job.id} failed: ${e.message}`);
      throw e;
    }
  }

  async autoClaimDRep(claim: DRepClaimJobResponse) {
    const { stakeKey, isRegistered, retired, view } = claim;
    if (!isRegistered)
      return {
        success: false,
        message: 'Not registered',
        isRegistered: false,
        stakeKey,
        view,
      };
    if (retired)
      return {
        success: false,
        message: 'Retired',
        isRegistered: true,
        stakeKey,
        view,
      };

    const dto: createDrepDto = {
      voter_id: view,
      drep_bech32: view,
      stake_addr: stakeKey,
      signatures: [
        {
          key: claim.signatureKey,
          signature: claim.signature,
          type: 'drep',
        },
      ],
    };

    try {
      const { insertedDrep, insertedSig } = await this.registerDrep(dto);
      return {
        success: true,
        message: 'Auto-claimed',
        isRegistered: true,
        view: insertedSig?.drep_bech32,
        stakeKey: insertedSig?.stakeKey,
        drepId: insertedDrep?.id,
      };
    } catch (e: any) {
      this.logger.error(`Registration failed: ${e.message}`);
      // A rejected proof or another owner's claim fails the same way on every retry.
      if (e instanceof SiteClaimRejectedError)
        throw new UnrecoverableError(e.message);
      throw e;
    }
  }

  async registerDrep(dto: createDrepDto) {
    const result = await claimSiteProfile(this.voltaireService, dto);
    return {
      insertedDrep: { id: result.profileId },
      insertedSig: result.signature,
      isUpdate: !result.created,
    };
  }
}
