import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DefaultHandleResolver } from './default-handle-resolver';
import { DrepHandleIndex } from './drep-handle-index';
import { HandleCache } from './handle-cache';
import { HandleClient } from './handle-client';
import { HandleRequestQueue } from './handle-request-queue';

import { HandleController } from './handle.controller';

@Module({
  controllers: [HandleController],
  imports: [ConfigModule],
  providers: [
    HandleClient,
    HandleRequestQueue,
    DefaultHandleResolver,
    HandleCache,
    DrepHandleIndex,
  ],
  exports: [HandleClient, DefaultHandleResolver, HandleCache, DrepHandleIndex],
})
export class HandleModule {}
