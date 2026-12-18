import { z } from 'zod';

/** Providers a person can connect with their own account; each one pays for its own requests. */
export const aiProviderIds = ['openrouter'] as const;
export const aiProviderId = z.enum(aiProviderIds);
export type AiProviderId = z.infer<typeof aiProviderId>;

export type AiProviderFailure =
  /** The provider no longer accepts the person's key: they revoked it or it expired. */
  | 'unauthorized'
  /** Their provider account cannot pay for the request. */
  | 'payment_required'
  | 'model_unavailable'
  | 'rate_limited'
  | 'unavailable';

export class AiProviderError extends Error {
  constructor(
    readonly failure: AiProviderFailure,
    /** The provider's own explanation, shown to the person so they can fix their account. */
    readonly detail?: string,
  ) {
    super(`AI provider request failed: ${failure}`);
  }
}

export interface AiCompletionRequest {
  system: string;
  prompt: string;
  /** A JSON Schema the reply must follow; the reply is then JSON text. */
  schema: { name: string; schema: Record<string, unknown> };
  maxTokens: number;
  model?: string;
}

export interface AiProvider {
  readonly id: AiProviderId;
  /** Where to send the person to approve a key for this site. */
  authorizationUrl(input: {
    callbackUrl: string;
    codeChallenge: string;
    state?: string;
  }): string;
  /** Trades the approval code for the person's own key. */
  exchangeCode(input: { code: string; codeVerifier: string }): Promise<string>;
  /** One completion billed to the key's owner; resolves with the reply text. */
  complete(
    key: string,
    request: AiCompletionRequest,
    signal?: AbortSignal,
  ): Promise<string>;
}
