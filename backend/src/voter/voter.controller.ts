import { Controller, Get, Param, Query } from '@nestjs/common';
import { VoterService } from './voter.service';
import { ZodValidationPipe } from 'src/common/validation';
import {
  voterGovActionsQuerySchema,
  voterIdentityParam,
} from './voter.schemas';
import type { VoterGovActionsQuery } from './voter.schemas';

@Controller('voters')
export class VoterController {
  constructor(private readonly voterService: VoterService) {}
  //can either be a stakeKey, raw address hex or a drepid
  @Get(':voterIdentity')
  getVoter(
    @Param('voterIdentity', new ZodValidationPipe(voterIdentityParam))
    voterIdentity: string,
  ) {
    return this.voterService.getVoter(voterIdentity);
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
