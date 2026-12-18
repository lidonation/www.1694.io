import { Address } from '@emurgo/cardano-serialization-lib-nodejs';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DefaultHandleResolver } from './default-handle-resolver';
import { HandleClient } from './handle-client';
import { HandleModule } from './handle.module';
import { HandleRequestQueue } from './handle-request-queue';

// CIP-19 headers with distinct payment and stake credentials.
const payment = 'ab'.repeat(28);
const stake = 'cd'.repeat(28);
function bech32(hex: string, prefix?: string): string {
  const address = Address.from_hex(hex);
  try {
    return address.to_bech32(prefix);
  } finally {
    address.free();
  }
}
const mainnetStake = bech32(`e1${stake}`);
const previewStake = bech32(`e0${stake}`);
const previewOrigin = 'https://preview.api.handle.me';

function setup(network = 'preview', enabled = 'true') {
  const config = new ConfigService({
    CARDANO_NETWORK: network,
    ADA_HANDLE_ENABLED: enabled,
  });
  const queue = { acquire: vi.fn().mockResolvedValue(true) };
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  const client = new HandleClient(
    config,
    queue as unknown as HandleRequestQueue,
  );
  const resolver = new DefaultHandleResolver(config, client);
  return { resolver, fetch, queue, config };
}

function answerHolder(address: string, defaultHandle = 'chosen') {
  return Response.json({
    address,
    default_handle: defaultHandle,
    total_handles: 2,
    handles: ['first', defaultHandle],
  });
}

function answerHandle(holder: string, name = 'chosen', type = 'handle') {
  return Response.json({ name, holder, handle_type: type });
}

afterEach(() => vi.unstubAllGlobals());

describe('DefaultHandleResolver', () => {
  it.each([
    ['stake key', previewStake, previewStake],
    ['base key/key', bech32(`00${payment}${stake}`), previewStake],
    ['base script/key', bech32(`10${payment}${stake}`), previewStake],
    ['base key/script', bech32(`20${payment}${stake}`), bech32(`f0${stake}`)],
    [
      'base script/script',
      bech32(`30${payment}${stake}`),
      bech32(`f0${stake}`),
    ],
    ['stake script', bech32(`f0${stake}`), bech32(`f0${stake}`)],
    ['enterprise key', bech32(`60${payment}`), bech32(`60${payment}`)],
    ['enterprise script', bech32(`70${payment}`), bech32(`70${payment}`)],
  ])(
    'queries the canonical holder for %s and uses the declared default',
    async (_, input, holder) => {
      const { resolver, fetch } = setup();
      fetch
        .mockResolvedValueOnce(answerHolder(holder))
        .mockResolvedValueOnce(answerHandle(holder));

      const result = await resolver.resolve(input);

      expect(result).toEqual({
        kind: 'found',
        value: {
          handle: 'chosen',
          kind: 'handle',
          checkedAt: expect.any(String) as string,
        },
      });
      if (result.kind === 'found') {
        expect(new Date(result.value.checkedAt).toISOString()).toBe(
          result.value.checkedAt,
        );
      }
      expect(fetch.mock.calls.map(([url]) => url)).toEqual([
        `${previewOrigin}/holders/${holder}`,
        `${previewOrigin}/handles/chosen`,
      ]);
    },
  );

  it('accepts a corresponding NFT subhandle on Mainnet', async () => {
    const { resolver, fetch } = setup('mainnet');
    fetch
      .mockResolvedValueOnce(answerHolder(mainnetStake, 'chosen@root'))
      .mockResolvedValueOnce(
        answerHandle(mainnetStake, 'chosen@root', 'nft_subhandle'),
      );
    await expect(resolver.resolve(mainnetStake)).resolves.toMatchObject({
      kind: 'found',
      value: { handle: 'chosen@root', kind: 'nft_subhandle' },
    });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `https://api.handle.me/holders/${mainnetStake}`,
      'https://api.handle.me/handles/chosen%40root',
    ]);
  });

  it.each([
    ['transferred to another holder', bech32(`e0${payment}`), 'handle'],
    ['wrong network', mainnetStake, 'handle'],
    ['virtual', previewStake, 'virtual_subhandle'],
  ])('does not display a record that is %s', async (_, holder, type) => {
    const { resolver, fetch } = setup();
    const name = type === 'virtual_subhandle' ? 'chosen@root' : 'chosen';
    fetch
      .mockResolvedValueOnce(answerHolder(previewStake, name))
      .mockResolvedValueOnce(answerHandle(holder, name, type));
    await expect(resolver.resolve(previewStake)).resolves.toEqual({
      kind: 'not_found',
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['wrong-network stake', mainnetStake],
    ['wrong-network base', bech32(`01${payment}${stake}`)],
    ['wrong-network enterprise', bech32(`61${payment}`)],
    ['pointer address', bech32(`40${payment}000000`)],
    ['wrong HRP', bech32(`e0${stake}`, 'addr_test')],
    ['invalid address', 'stake_test1not_an_address'],
  ])('rejects %s without contacting the provider', async (_, input) => {
    const { resolver, fetch, queue } = setup();
    await expect(resolver.resolve(input)).resolves.toEqual({
      kind: 'unavailable',
      reason: 'invalid_identifier',
    });
    expect(queue.acquire).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not look up a handle if the holder has no default', async () => {
    const { resolver, fetch } = setup();
    fetch.mockResolvedValueOnce(
      Response.json({
        address: previewStake,
        default_handle: null,
        total_handles: 0,
      }),
    );
    await expect(resolver.resolve(previewStake)).resolves.toEqual({
      kind: 'not_found',
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each(['holder', 'handle'])('preserves a %s miss', async (step) => {
    const { resolver, fetch } = setup();
    if (step === 'handle')
      fetch.mockResolvedValueOnce(answerHolder(previewStake));
    fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(resolver.resolve(previewStake)).resolves.toEqual({
      kind: 'not_found',
    });
    expect(fetch).toHaveBeenCalledTimes(step === 'handle' ? 2 : 1);
  });

  it.each(['holder', 'handle'])(
    'does not turn a %s outage into a miss',
    async (step) => {
      const { resolver, fetch } = setup();
      if (step === 'handle')
        fetch.mockResolvedValueOnce(answerHolder(previewStake));
      fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
      await expect(resolver.resolve(previewStake)).resolves.toEqual({
        kind: 'unavailable',
        reason: 'upstream',
      });
      expect(fetch).toHaveBeenCalledTimes(step === 'handle' ? 2 : 1);
    },
  );

  it('does not accept an unrelated handle name even if the holder matches', async () => {
    const { resolver, fetch } = setup();
    fetch
      .mockResolvedValueOnce(answerHolder(previewStake))
      .mockResolvedValueOnce(answerHandle(previewStake, 'unrelated'));
    await expect(resolver.resolve(previewStake)).resolves.toEqual({
      kind: 'unavailable',
      reason: 'malformed',
    });
  });

  it('does not touch the queue or provider when switched off', async () => {
    const { resolver, fetch, queue } = setup('preview', 'false');
    await expect(resolver.resolve(previewStake)).resolves.toEqual({
      kind: 'unavailable',
      reason: 'disabled',
    });
    expect(queue.acquire).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('provides the resolver through HandleModule', async () => {
    const { config, queue, fetch } = setup();
    const module = await Test.createTestingModule({ imports: [HandleModule] })
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(HandleRequestQueue)
      .useValue(queue)
      .compile();
    try {
      fetch
        .mockResolvedValueOnce(answerHolder(previewStake))
        .mockResolvedValueOnce(answerHandle(previewStake));
      await expect(
        module.get(DefaultHandleResolver).resolve(previewStake),
      ).resolves.toMatchObject({ kind: 'found' });
      expect(Reflect.getMetadata('exports', HandleModule)).toContain(
        DefaultHandleResolver,
      );
    } finally {
      await module.close();
    }
  });
});
