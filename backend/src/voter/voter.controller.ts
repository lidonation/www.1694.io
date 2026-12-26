import { Controller, Get, Headers, Param, Query } from '@nestjs/common';
import { OG_RENDER_HEADER, VoterOgWatch } from 'src/og-images/voter-og.watch';
import { VoterService } from './voter.service';
import { ZodValidationPipe } from 'src/common/validation';
import {
  voterGovActionsQuerySchema,
  voterIdentityParam,
  voterRecordParam,
} from './voter.schemas';
import type { VoterGovActionsQuery } from './voter.schemas';

@Controller('voters')
export class VoterController {
  constructor(
    private readonly voterService: VoterService,
    private readonly voterOg: VoterOgWatch,
  ) {}
  /** A stake address, in bech32 or as the hex a wallet reports, or a DRep ID. */
  @Get(':voterIdentity')
  async getVoter(
    @Param('voterIdentity', new ZodValidationPipe(voterRecordParam))
    voterIdentity: string,
    @Headers(OG_RENDER_HEADER) ogRender?: string,
  ) {
    const voter = await this.voterService.getVoter(voterIdentity);
    // A new or moved delegation queues the voter's share image (#799); the
    // render's own read of this record is not a visit.
    if (!ogRender) this.voterOg.served(voter);
    return voter;
  }
  @Get(':stakeKey/delegation')
  getAdaHolderCurrentDelegation(
    @Param('stakeKey', new ZodValidationPipe(voterIdentityParam))
    stakeKey: string,
  ) {
    return this.voterService.getAdaHolderCurrentDelegation(stakeKey);
  }
  //can either be a stakeKey, raw address hex or a drepid
  @Get(':voterIdentity/governance-actions')
  getGovActions(
    @Param('voterIdentity', new ZodValidationPipe(voterIdentityParam))
    voterIdentity: string,
    @Query(new ZodValidationPipe(voterGovActionsQuerySchema))
    { page, perPage, drep }: VoterGovActionsQuery,
  ) {
    return this.voterService.getGovActions(voterIdentity, page, perPage, drep);
  }
}
