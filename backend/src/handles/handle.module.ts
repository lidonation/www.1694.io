import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DefaultHandleResolver } from './default-handle-resolver';
import { HandleCache } from './handle-cache';
import { HandleClient } from './handle-client';
import { HandleRequestQueue } from './handle-request-queue';

@Module({
  imports: [ConfigModule],
  providers: [
    HandleClient,
    HandleRequestQueue,
    DefaultHandleResolver,
    HandleCache,
  ],
  exports: [HandleClient, DefaultHandleResolver, HandleCache],
})
export class HandleModule {}
