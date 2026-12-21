import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrivateUploadStore } from '../attachment/private-upload.store';
import { DEFAULT_OG_IMAGE_TYPES, OG_IMAGE_TYPES } from './og-images.contract';
import { OgImagesController } from './og-images.controller';
import { OgImagesService } from './og-images.service';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import { OG_QUEUE } from './queue';

@Module({
  imports: [BullModule.registerQueue({ name: OG_QUEUE })],
  controllers: [OgImagesController],
  providers: [
    OgImagesService,
    OgRenderEnqueuer,
    PrivateUploadStore,
    { provide: OG_IMAGE_TYPES, useValue: DEFAULT_OG_IMAGE_TYPES },
  ],
  exports: [OgImagesService, OgRenderEnqueuer],
})
export class OgImagesModule {}
