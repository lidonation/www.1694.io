import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HandleCache } from './handle-cache';
import { HandleClient } from './handle-client';
import { HandleRequestQueue } from './handle-request-queue';

@Module({
  imports: [ConfigModule],
  providers: [HandleClient, HandleRequestQueue, HandleCache],
  exports: [HandleClient, HandleCache],
})
export class HandleModule {}
