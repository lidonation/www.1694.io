import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HandleClient } from './handle-client';
import { HandleRequestQueue } from './handle-request-queue';

@Module({
  imports: [ConfigModule],
  providers: [HandleClient, HandleRequestQueue],
  exports: [HandleClient],
})
export class HandleModule {}
