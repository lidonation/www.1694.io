import { Injectable, NotFoundException } from '@nestjs/common';
import type { AiProvider, AiProviderId } from './ai-provider';
import { OpenRouterProvider } from './openrouter.provider';

/** The one place that knows which class serves each provider. */
@Injectable()
export class AiProviderFactory {
  private readonly providers: ReadonlyMap<AiProviderId, AiProvider>;

  constructor(openRouter: OpenRouterProvider) {
    this.providers = new Map<AiProviderId, AiProvider>([
      [openRouter.id, openRouter],
    ]);
  }

  ids(): AiProviderId[] {
    return [...this.providers.keys()];
  }

  get(id: AiProviderId): AiProvider {
    const provider = this.providers.get(id);
    if (!provider) throw new NotFoundException('Unknown AI provider');
    return provider;
  }
}
