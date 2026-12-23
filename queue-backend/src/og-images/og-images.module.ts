import { Module } from '@nestjs/common';
import { OgImageStore } from './og-image.store';
import { OgImagesWorker } from './og-images.worker';
import { checkedOgTypes, OG_TYPES } from './og-type';
import { OG_TYPE_DEFINITIONS } from './types';

@Module({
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
