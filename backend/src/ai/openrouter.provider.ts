import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  AiProviderError,
  type AiCompletionRequest,
  type AiProvider,
} from './ai-provider';

import { OpenRouterCatalog } from './openrouter-catalog';
import { outboundFetch } from '../common/http/shared/http-client';

const BASE_URL = 'https://openrouter.ai';
export const OPENROUTER_DEFAULT_MODEL = 'anthropic/claude-sonnet-5.5';
const REQUEST_TIMEOUT_MS = 90_000;
const DETAIL_LIMIT = 300;

const keyResponse = z.object({ key: z.string().min(1) });
const completionResponse = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
    .min(1),
});

const errorResponse = z.object({
  error: z.object({ message: z.string().trim().min(1) }),
});

async function failure(response: Response): Promise<AiProviderError> {
  const parsed = errorResponse.safeParse(
    await response.json().catch(() => null),
  );
  const message = parsed.success ? parsed.data.error.message : undefined;
  const detail =
    message && message.length > DETAIL_LIMIT
      ? `${message.slice(0, DETAIL_LIMIT - 1).trimEnd()}…`
      : message;
  const { status } = response;
  if (status === 401 || status === 403)
    return new AiProviderError('unauthorized', detail);
  if (status === 402) return new AiProviderError('payment_required', detail);
  if (status === 429) return new AiProviderError('rate_limited', detail);
  return new AiProviderError('unavailable', detail);
}

@Injectable()
export class OpenRouterProvider implements AiProvider {
  readonly id = 'openrouter' as const;
  private readonly models = new OpenRouterCatalog();
  private readonly model: string;

  constructor(config: ConfigService) {
    this.model =
      config.get<string>('OPENROUTER_MODEL')?.trim() ||
      OPENROUTER_DEFAULT_MODEL;
  }

  authorizationUrl({
    callbackUrl,
    codeChallenge,
    state,
  }: {
    callbackUrl: string;
    codeChallenge: string;
    state?: string;
  }) {
    const url = new URL('/auth', BASE_URL);
    url.searchParams.set('callback_url', callbackUrl);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('key_label', '1694.io Voting Center');
    if (state) url.searchParams.set('state', state);
    return url.toString();
  }

  async exchangeCode({
    code,
    codeVerifier,
  }: {
    code: string;
    codeVerifier: string;
  }) {
    const response = await this.post('/api/v1/auth/keys', {
      code,
      code_verifier: codeVerifier,
      code_challenge_method: 'S256',
    });
    const parsed = keyResponse.safeParse(response);
    if (!parsed.success) throw new AiProviderError('unavailable');
    return parsed.data.key;
  }

  async catalog() {
    return { defaultModel: this.model, models: await this.models.list() };
  }

  async complete(
    key: string,
    { system, prompt, schema, maxTokens, model }: AiCompletionRequest,
    signal?: AbortSignal,
  ) {
    if (
      model &&
      !(await this.models.list()).some((option) => option.id === model)
    )
      throw new AiProviderError('model_unavailable');
    const response = await this.post(
      '/api/v1/chat/completions',
      {
        model: model ?? this.model,
        ...(model && { provider: { require_parameters: true } }),
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: { ...schema, strict: true },
        },
      },
      key,
      signal,
      model,
    );
    const parsed = completionResponse.safeParse(response);
    const text = parsed.success ? parsed.data.choices[0].message.content : null;
    if (!text) throw new AiProviderError('unavailable');
    return text;
  }

  private async post(
    path: string,
    body: unknown,
    key?: string,
    signal?: AbortSignal,
    selectedModel?: string,
  ): Promise<unknown> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await outboundFetch(new URL(path, BASE_URL), {
        upstream: 'openrouter',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'HTTP-Referer': 'https://www.1694.io',
          'X-Title': '1694.io',
          ...(key && { authorization: `Bearer ${key}` }),
        },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch {
      throw new AiProviderError('unavailable');
    }
    if (selectedModel && response.status === 404)
      throw new AiProviderError('model_unavailable');
    // A completion can be forbidden by moderation or policy with a valid key.
    if (key && response.status === 403)
      throw new AiProviderError('unavailable');
    if (!response.ok) throw await failure(response);
    return response.json().catch(() => null);
  }
}
