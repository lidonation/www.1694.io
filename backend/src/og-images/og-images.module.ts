import { Module } from '@nestjs/common';
import { PrivateUploadStore } from '../attachment/private-upload.store';
import { DEFAULT_OG_IMAGE_TYPES, OG_IMAGE_TYPES } from './og-images.contract';
import { OgImagesController } from './og-images.controller';
import { OgImagesService } from './og-images.service';

@Module({
  controllers: [OgImagesController],
  providers: [
    OgImagesService,
    PrivateUploadStore,
    { provide: OG_IMAGE_TYPES, useValue: DEFAULT_OG_IMAGE_TYPES },
  ],
  exports: [OgImagesService],
})
export class OgImagesModule {}
