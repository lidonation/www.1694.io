import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { OgImageStore } from './og-image.store';
import { OgImagesWorker } from './og-images.worker';
import { OgMetricsController } from './og-metrics';
import { checkedOgTypes, OG_TYPES } from './og-type';
import { OG_TYPE_DEFINITIONS } from './types';
import { OG_QUEUE } from './queue';

@Module({
  imports: [
    BullModule.registerQueue({ name: OG_QUEUE }),
    BullBoardModule.forFeature({ name: OG_QUEUE, adapter: BullMQAdapter }),
  ],
  controllers: [OgMetricsController],
  providers: [
    OgImageStore,
    OgImagesWorker,
    {
      provide: OG_TYPES,
      useFactory: () => checkedOgTypes(OG_TYPE_DEFINITIONS),
    },
  ],
})
export class OgImagesModule {}
