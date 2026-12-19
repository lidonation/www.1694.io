import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DefaultHandleResolver } from './default-handle-resolver';
import type { DrepHandleIndex } from './drep-handle-index';
import type { HandleBackfill } from './handle-backfill';
import type { HandleCache } from './handle-cache';
import { HANDLE_WARMUP_MAX, HandleWarmup } from './handle-warmup';

const SELF_HOSTED =
  'http://koios-gateway-mainnet-handles-api.koios-gateway.svc.cluster.local:3141';
const id = (prefix: string, bytes: number[]) =>
  bech32.encode(prefix, bech32.toWords(bytes), 200);
const stake = (byte = 1) =>
  id('stake', [0xe1, ...new Array<number>(28).fill(byte)]);
const base = id('addr', [
  0x01,
  ...new Array<number>(28).fill(9),
  ...new Array<number>(28).fill(1),
]);
const drep = id('drep', [0x22, ...new Array<number>(28).fill(3)]);
const previewStake = id('stake_test', [0xe0, ...new Array<number>(28).fill(1)]);

const lookup = vi.fn<HandleCache['lookup']>();
const schedule = vi.fn<HandleBackfill['schedule']>();
const resolve = vi.fn<DefaultHandleResolver['resolve']>();
const index = vi.fn<DrepHandleIndex['lookup']>();

function warmup(apiUrl?: string, enabled = 'true') {
  return new HandleWarmup(
    new ConfigService({
      CARDANO_NETWORK: 'mainnet',
      ADA_HANDLE_ENABLED: enabled,
      ADA_HANDLE_API_URL: apiUrl,
    }),
    { lookup } as unknown as HandleCache,
    { schedule } as unknown as HandleBackfill,
    { resolve } as unknown as DefaultHandleResolver,
    { lookup: index } as unknown as DrepHandleIndex,
  );
}

const settle = () => new Promise((done) => setImmediate(done));

beforeEach(() => {
  vi.clearAllMocks();
  lookup.mockImplementation(
    async (_key, load) =>
      ({ ...(await load()), checkedAt: 0, expiresAt: 0 }) as Awaited<
        ReturnType<HandleCache['lookup']>
      >,
  );
  resolve.mockResolvedValue({ kind: 'not_found' });
  index.mockResolvedValue({ kind: 'not_found' });
});

describe('Handle warm-up', () => {
  it.each([
    ['the public API', undefined, 'true'],
    ['handles switched off', SELF_HOSTED, 'false'],
  ])('warms nothing against %s', async (_case, url, enabled) => {
    warmup(url, enabled).warm([stake(), drep]);
    await settle();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('warms each holder and DRep once, by canonical key, through the right source', async () => {
    warmup(SELF_HOSTED).warm([stake(), base, drep, stake(), drep]);
    await settle();
    expect(lookup.mock.calls.map(([key]) => key)).toEqual([stake(), drep]);
    expect(resolve).toHaveBeenCalledExactlyOnceWith(stake());
    expect(index).toHaveBeenCalledExactlyOnceWith(drep);
  });

  it('skips identifiers that are invalid or of another network', async () => {
    warmup(SELF_HOSTED).warm([
      'stake1invalid',
      previewStake,
      '',
      'x'.repeat(200),
    ]);
    await settle();
    expect(lookup).not.toHaveBeenCalled();
  });

  it(`warms at most ${HANDLE_WARMUP_MAX} identifiers per call`, async () => {
    const many = Array.from({ length: HANDLE_WARMUP_MAX + 20 }, (_, i) =>
      id('stake', [0xe1, ...new Array<number>(27).fill(7), i]),
    );
    warmup(SELF_HOSTED).warm(many);
    await settle();
    expect(lookup).toHaveBeenCalledTimes(HANDLE_WARMUP_MAX);
  });

  it('does not start a second warm-up for a key already in flight', async () => {
    let release!: () => void;
    lookup.mockImplementation(
      () =>
        new Promise((done) => {
          release = () => done({ kind: 'unavailable', reason: 'disabled' });
        }),
    );
    const service = warmup(SELF_HOSTED);
    service.warm([stake()]);
    service.warm([stake()]);
    expect(lookup).toHaveBeenCalledTimes(1);
    release();
    await settle();
    service.warm([stake()]);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('hands busy identifiers to the background fill and never throws', async () => {
    lookup
      .mockResolvedValueOnce({ kind: 'unavailable', reason: 'busy' })
      .mockRejectedValueOnce(new Error('redis down'));
    const service = warmup(SELF_HOSTED);
    expect(() => service.warm([stake(1), stake(2)])).not.toThrow();
    await settle();
    expect(schedule).toHaveBeenCalledExactlyOnceWith(
      stake(1),
      expect.any(Function),
    );
  });
});
