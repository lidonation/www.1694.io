import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiConnectionStore } from './ai-connection.store';
import { AiProviderFactory } from './ai-provider.factory';
import { OpenRouterProvider } from './openrouter.provider';

@Module({
  imports: [ConfigModule],
  providers: [OpenRouterProvider, AiProviderFactory, AiConnectionStore],
  exports: [AiProviderFactory, AiConnectionStore],
})
export class AiModule {}
