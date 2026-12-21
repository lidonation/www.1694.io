import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrivateUploadStore } from '../attachment/private-upload.store';
import { BudgetProposalLinks } from './budget-proposal-links';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { DRepOgWatch } from './drep-og.watch';
import {
  FundedEntityLinks,
  FundedEntityOgWatch,
} from './funded-entity-og.watch';
import { GovernanceActionOgWatch } from './governance-action-og.watch';
import { DEFAULT_OG_IMAGE_TYPES, OG_IMAGE_TYPES } from './og-images.contract';
import { OgImagesController } from './og-images.controller';
import { OgImagesService } from './og-images.service';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import { OG_QUEUE } from './queue';
import { VoterOgWatch } from './voter-og.watch';

@Module({
  imports: [
    BullModule.registerQueue({ name: OG_QUEUE }),
    GatewayActionsModule,
    BlockfrostModule,
  ],
  controllers: [OgImagesController],
  providers: [
    OgImagesService,
    OgRenderEnqueuer,
    GovernanceActionOgWatch,
    BudgetProposalLinks,
    DRepOgWatch,
    FundedEntityLinks,
    FundedEntityOgWatch,
    VoterOgWatch,
    PrivateUploadStore,
    { provide: OG_IMAGE_TYPES, useValue: DEFAULT_OG_IMAGE_TYPES },
  ],
  exports: [OgImagesService, OgRenderEnqueuer, VoterOgWatch],
})
export class OgImagesModule {}
