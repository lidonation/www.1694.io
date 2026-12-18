import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DrepHandleIndex } from './drep-handle-index';
import { HandleClient } from './handle-client';
import { HandleRequestQueue } from './handle-request-queue';

@Module({
  imports: [ConfigModule],
  providers: [HandleClient, HandleRequestQueue, DrepHandleIndex],
  exports: [HandleClient, DrepHandleIndex],
})
export class HandleModule {}
