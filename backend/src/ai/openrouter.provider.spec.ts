import { afterEach, expect, test, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { AiProviderError } from './ai-provider';
import { AiProviderFactory } from './ai-provider.factory';
import {
  OPENROUTER_DEFAULT_MODEL,
  OpenRouterProvider,
} from './openrouter.provider';

const provider = (model?: string) =>
  new OpenRouterProvider(
    new ConfigService(model === undefined ? {} : { OPENROUTER_MODEL: model }),
  );
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const request = {
  system: 'system',
  prompt: 'prompt',
  schema: { name: 'answer', schema: { type: 'object' } },
  maxTokens: 100,
};

afterEach(() => vi.unstubAllGlobals());

test('sends the person to OpenRouter with an S256 challenge, our callback and their state', () => {
  const url = new URL(
    provider().authorizationUrl({
      callbackUrl: 'https://www.1694.io/en/voting-center/connect/openrouter',
      codeChallenge: 'c'.repeat(43),
      state: 's'.repeat(32),
    }),
  );
  expect(url.origin + url.pathname).toBe('https://openrouter.ai/auth');
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    callback_url: 'https://www.1694.io/en/voting-center/connect/openrouter',
    code_challenge: 'c'.repeat(43),
    code_challenge_method: 'S256',
    state: 's'.repeat(32),
  });
});

test('trades the code and verifier for the person’s key without sending any key of ours', async () => {
  const fetch = vi
    .fn<
      (
        url: URL,
        init: { body: string; headers: Record<string, string> },
      ) => Promise<Response>
    >()
    .mockResolvedValue(reply(200, { key: 'sk-or-user' }));
  vi.stubGlobal('fetch', fetch);
  await expect(
    provider().exchangeCode({ code: 'code', codeVerifier: 'v'.repeat(43) }),
  ).resolves.toBe('sk-or-user');
  const [url, init] = fetch.mock.calls[0];
  expect(String(url)).toBe('https://openrouter.ai/api/v1/auth/keys');
  expect(JSON.parse(init.body)).toEqual({
    code: 'code',
    code_verifier: 'v'.repeat(43),
    code_challenge_method: 'S256',
  });
  expect(init.headers.authorization).toBeUndefined();

  fetch.mockResolvedValueOnce(reply(403, { error: 'bad code' }));
  await expect(
    provider().exchangeCode({ code: 'code', codeVerifier: 'v'.repeat(43) }),
  ).rejects.toMatchObject({ failure: 'unauthorized' });
  fetch.mockResolvedValueOnce(reply(200, {}));
  await expect(
    provider().exchangeCode({ code: 'code', codeVerifier: 'v'.repeat(43) }),
  ).rejects.toMatchObject({ failure: 'unavailable' });
});

test('bills the completion to the person’s key with a strict JSON schema and the configured model', async () => {
  const fetch = vi.fn(
    (_url: URL, _init: { body: string; headers: Record<string, string> }) =>
      Promise.resolve(
        reply(200, { choices: [{ message: { content: '{"ok":true}' } }] }),
      ),
  );
  vi.stubGlobal('fetch', fetch);
  await expect(provider().complete('sk-or-user', request)).resolves.toBe(
    '{"ok":true}',
  );
  const [url, init] = fetch.mock.calls[0];
  expect(String(url)).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(init.headers.authorization).toBe('Bearer sk-or-user');
  expect(JSON.parse(init.body)).toMatchObject({
    model: OPENROUTER_DEFAULT_MODEL,
    max_tokens: 100,
    messages: [
      { role: 'system', content: 'system' },
      { role: 'user', content: 'prompt' },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'answer', strict: true },
    },
  });
  await provider('openai/gpt-6.2-sol').complete('sk-or-user', request);
  expect(
    (JSON.parse(fetch.mock.calls[1][1].body) as { model: string }).model,
  ).toBe('openai/gpt-6.2-sol');
});

test.each([
  [401, 'unauthorized'],
  [403, 'unavailable'],
  [402, 'payment_required'],
  [429, 'rate_limited'],
  [500, 'unavailable'],
] as const)('reports HTTP %i as %s', async (status, failure) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(status, {})));
  const error = await provider()
    .complete('sk-or-user', request)
    .catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(AiProviderError);
  expect(error).toMatchObject({ failure });
});

test("keeps OpenRouter's own explanation of a failure, clipped", async () => {
  const message =
    'This request requires more credits, or fewer max_tokens. You requested up to 100 tokens, but can only afford 0.';
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(reply(402, { error: { code: 402, message } }))
      .mockResolvedValueOnce(
        reply(429, { error: { message: `  ${'x'.repeat(400)} ` } }),
      )
      .mockResolvedValueOnce(reply(500, { error: 'not an object' })),
  );
  await expect(
    provider().complete('sk-or-user', request),
  ).rejects.toMatchObject({ failure: 'payment_required', detail: message });
  const long = (await provider()
    .complete('sk-or-user', request)
    .catch((caught: unknown) => caught)) as AiProviderError;
  expect(long.detail).toHaveLength(300);
  expect(long.detail?.endsWith('…')).toBe(true);
  const bare = (await provider()
    .complete('sk-or-user', request)
    .catch((caught: unknown) => caught)) as AiProviderError;
  expect(bare.detail).toBeUndefined();
});

test('reports network failures and empty replies as unavailable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  await expect(
    provider().complete('sk-or-user', request),
  ).rejects.toMatchObject({ failure: 'unavailable' });
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        reply(200, { choices: [{ message: { content: null } }] }),
      ),
  );
  await expect(
    provider().complete('sk-or-user', request),
  ).rejects.toMatchObject({ failure: 'unavailable' });
});

test('the factory serves OpenRouter and refuses providers it does not know', () => {
  const openRouter = provider();
  const factory = new AiProviderFactory(openRouter);
  expect(factory.ids()).toEqual(['openrouter']);
  expect(factory.get('openrouter')).toBe(openRouter);
  expect(() => factory.get('other' as never)).toThrow(
    expect.objectContaining({ status: 404 }),
  );
});

const catalogModel = (
  id: string,
  supported_parameters = ['structured_outputs', 'response_format'],
) => ({
  id,
  name: id,
  supported_parameters,
  architecture: { input_modalities: ['text'], output_modalities: ['text'] },
});

test('shares a credential-free catalog refresh and only exposes compatible models', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
    reply(200, {
      data: [
        catalogModel('vendor/compatible'),
        catalogModel('vendor/plain', ['response_format']),
      ],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const openrouter = provider();
  const both = await Promise.all([openrouter.catalog(), openrouter.catalog()]);
  expect(both[0]).toEqual(both[1]);
  expect(both[0].models).toEqual([
    { id: 'vendor/compatible', name: 'vendor/compatible' },
  ]);
  expect(fetch.mock.calls[0][0]).toMatchObject({
    href: 'https://openrouter.ai/api/v1/models',
  });
  expect(fetch.mock.calls[0][1]?.headers).toBeUndefined();
  await openrouter.catalog();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('uses the exact selected model, rejecting unlisted choices without a completion', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  fetch.mockResolvedValueOnce(
    reply(200, { data: [catalogModel('vendor/compatible')] }),
  );
  fetch.mockResolvedValueOnce(
    reply(200, { choices: [{ message: { content: '{}' } }] }),
  );
  vi.stubGlobal('fetch', fetch);
  const openrouter = provider();
  await expect(
    openrouter.complete('key', { ...request, model: 'vendor/unknown' }),
  ).rejects.toMatchObject({ failure: 'model_unavailable' });
  expect(fetch).toHaveBeenCalledTimes(1);
  await expect(
    openrouter.complete('key', { ...request, model: 'vendor/compatible' }),
  ).resolves.toBe('{}');
  const body = fetch.mock.calls[1][1]?.body;
  if (typeof body !== 'string') throw new Error('Expected JSON request');
  expect(JSON.parse(body)).toMatchObject({
    model: 'vendor/compatible',
    provider: { require_parameters: true },
  });
});

test('allows a cold retry after a transient catalog failure', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(503, {}))
    .mockResolvedValueOnce(reply(200, { data: [catalogModel('vendor/back')] }));
  vi.stubGlobal('fetch', fetch);
  const openrouter = provider();
  await expect(openrouter.catalog()).rejects.toMatchObject({
    failure: 'unavailable',
  });
  await expect(openrouter.catalog()).resolves.toMatchObject({
    models: [{ id: 'vendor/back' }],
  });
});

test('reports missing routes for explicit choices, not default completions', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(200, { data: [catalogModel('vendor/gone')] }))
    .mockResolvedValueOnce(reply(404, {}))
    .mockResolvedValueOnce(reply(404, {}));
  vi.stubGlobal('fetch', fetch);
  const openrouter = provider();
  await expect(
    openrouter.complete('key', { ...request, model: 'vendor/gone' }),
  ).rejects.toMatchObject({ failure: 'model_unavailable' });
  await expect(openrouter.complete('key', request)).rejects.toMatchObject({
    failure: 'unavailable',
  });
});

test('refreshes an expired catalog and throttles retries while serving the last good list', async () => {
  vi.useFakeTimers();
  try {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        reply(200, { data: [catalogModel('vendor/first')] }),
      )
      .mockResolvedValueOnce(reply(503, {}))
      .mockResolvedValueOnce(
        reply(200, { data: [catalogModel('vendor/second')] }),
      );
    vi.stubGlobal('fetch', fetch);
    const openrouter = provider();
    const original = await openrouter.catalog();
    vi.advanceTimersByTime(15 * 60_000);
    await expect(openrouter.catalog()).resolves.toEqual(original);
    await expect(openrouter.catalog()).resolves.toEqual(original);
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60_000);
    expect((await openrouter.catalog()).models[0].id).toBe('vendor/second');
  } finally {
    vi.useRealTimers();
  }
});
