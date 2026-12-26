import { Module } from '@nestjs/common';
import { OgImageStore } from './og-image.store';
import { OgImagesWorker } from './og-images.worker';
import { checkedOgTypes, OG_TYPES } from './og-type';
import { OgWatchState } from './og-watch.state';
import { OG_TYPE_DEFINITIONS } from './types';
import { drepWatch } from './watch/drep.watch';
import {
  FundedEntityLinks,
  fundedEntityWatch,
} from './watch/funded-entity.watch';
import { governanceActionWatch } from './watch/governance-action.watch';
import { OG_WATCHES, type OgWatch } from './watch/og-watch';
import { OgWatchWorker } from './watch/og-watch.worker';
import { surveyWatch } from './watch/survey.watch';

@Module({
  providers: [
    OgImageStore,
    OgImagesWorker,
    OgWatchState,
    OgWatchWorker,
    FundedEntityLinks,
    {
      provide: OG_TYPES,
      useFactory: () => checkedOgTypes(OG_TYPE_DEFINITIONS),
    },
    {
      provide: OG_WATCHES,
      inject: [FundedEntityLinks],
      useFactory: (links: FundedEntityLinks): OgWatch[] => [
        governanceActionWatch((ref) => links.recipients(ref)),
        surveyWatch(),
        drepWatch(),
        fundedEntityWatch(links),
      ],
    },
  ],
})
export class OgImagesModule {}
