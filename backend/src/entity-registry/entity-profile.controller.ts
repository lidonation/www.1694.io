import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import {
  entityPageSchema,
  type EntityPageQuery,
} from './entity-profile.contract';
import { CatalystProposalsService } from './catalyst-proposals.service';
import { EntityAwardsService } from './entity-awards.service';
import { EntityBodyOfWorkService } from './entity-body-of-work.service';
import { EntityProfileService } from './entity-profile.service';

@Controller('entities')
export class EntityProfileController {
  constructor(
    private readonly profiles: EntityProfileService,
    private readonly catalyst: CatalystProposalsService,
    private readonly entityAwards: EntityAwardsService,
    private readonly work: EntityBodyOfWorkService,
  ) {}
  @Header('Cache-Control', 'no-store')
  @Get(':slug')
  read(@Param('slug') slug: string) {
    return this.profiles.read(slug);
  }
  @Header('Cache-Control', 'no-store')
  @Get(':slug/governance-actions')
  actions(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(entityPageSchema)) query: EntityPageQuery,
  ) {
    return this.profiles.actions(slug, query);
  }
  @Header('Cache-Control', 'no-store')
  @Get(':slug/proposals')
  proposals(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(entityPageSchema)) query: EntityPageQuery,
  ) {
    return this.profiles.proposals(slug, query);
  }
  @Header('Cache-Control', 'no-store')
  @Get(':slug/catalyst-proposals')
  catalystProposals(@Param('slug') slug: string) {
    return this.catalyst.read(slug);
  }
  @Header('Cache-Control', 'no-store')
  @Get(':slug/awards')
  awards(@Param('slug') slug: string) {
    return this.entityAwards.read(slug);
  }
  @Header('Cache-Control', 'no-store')
  @Get(':slug/body-of-work')
  bodyOfWork(@Param('slug') slug: string) {
    return this.work.read(slug);
  }
  @Header('Cache-Control', 'no-store')
  @Get(':slug/record')
  record(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(entityPageSchema)) query: EntityPageQuery,
  ) {
    return this.profiles.record(slug, query);
  }
}
