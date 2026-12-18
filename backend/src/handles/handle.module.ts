import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DefaultHandleResolver } from './default-handle-resolver';
import { HandleClient } from './handle-client';
import { HandleRequestQueue } from './handle-request-queue';

@Module({
  imports: [ConfigModule],
  providers: [HandleClient, HandleRequestQueue, DefaultHandleResolver],
  exports: [HandleClient, DefaultHandleResolver],
})
export class HandleModule {}
