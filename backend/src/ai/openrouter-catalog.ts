import { z } from 'zod';
import { AiProviderError } from './ai-provider';
import { outboundFetch } from '../common/http/shared/http-client';

export const openRouterModelId = z
  .string()
  .max(200)
  .regex(/^[\w.-]+\/[\w.:-]+$/);
const entry = z.object({
  id: openRouterModelId,
  name: z.string().trim().min(1).max(200),
  supported_parameters: z.array(z.string()),
  architecture: z.object({
    input_modalities: z.array(z.string()),
    output_modalities: z.array(z.string()),
  }),
});
const catalog = z.object({ data: z.array(z.unknown()) });
const TTL = 15 * 60_000;
type Model = { id: string; name: string };

export class OpenRouterCatalog {
  private cache?: { models: Model[]; fetchedAt: number };
  private refresh?: Promise<Model[]>;
  private retryAfter = 0;
  private failedOnce = false;

  list(): Promise<Model[]> {
    const now = Date.now();
    if (this.cache && now - this.cache.fetchedAt < TTL)
      return Promise.resolve(this.cache.models);
    if (this.refresh !== undefined) return this.refresh;
    if (now < this.retryAfter) return this.fallback();
    this.refresh = this.fetchModels().finally(() => {
      this.refresh = undefined;
    });
    return this.refresh;
  }

  private fallback() {
    if (this.cache && Date.now() - this.cache.fetchedAt < 24 * 60 * 60_000)
      return Promise.resolve(this.cache.models);
    return Promise.reject(new AiProviderError('unavailable'));
  }

  private async fetchModels() {
    try {
      const response = await outboundFetch(
        new URL('https://openrouter.ai/api/v1/models'),
        {
          signal: AbortSignal.timeout(5_000),
          upstream: 'openrouter-catalog',
        },
      );
      if (!response.ok) throw new AiProviderError('unavailable');
      const { data } = catalog.parse(await response.json());
      const unique = new Map<string, Model>();
      for (const raw of data) {
        const parsed = entry.safeParse(raw);
        if (!parsed.success) continue;
        const {
          id,
          name,
          architecture,
          supported_parameters: params,
        } = parsed.data;
        if (
          architecture.input_modalities.includes('text') &&
          architecture.output_modalities.includes('text') &&
          params.includes('structured_outputs') &&
          params.includes('response_format')
        )
          unique.set(id, { id, name });
      }
      if (!unique.size) throw new AiProviderError('unavailable');
      const models = [...unique.values()].sort(
        (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
      );
      this.cache = { models, fetchedAt: Date.now() };
      this.failedOnce = false;
      return models;
    } catch {
      // Allow one immediate retry when there is no usable fallback.
      if (this.cache && Date.now() - this.cache.fetchedAt >= 24 * 60 * 60_000)
        this.cache = undefined;
      if (this.cache || this.failedOnce) this.retryAfter = Date.now() + 60_000;
      this.failedOnce = true;
      return this.fallback();
    }
  }
}
