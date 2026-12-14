import { METADATA_MAX_BYTES } from 'src/common/metadata-limits';
import type { IncomingMessage } from 'node:http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { ConfigService } from '@nestjs/config';
import {
  MetadataFetcher,
  MetadataFetchError,
  isPublicAddress,
} from './metadata-fetcher';
const mocks = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock('node:dns/promises', () => ({ lookup: mocks.lookup }));
vi.mock('node:https', () => ({ request: mocks.request }));
let targets: string[];
let responses: Array<{
  status?: number;
  headers?: Record<string, string>;
  chunks?: Buffer[];
  stall?: boolean;
}>;
let destroyed: boolean;
beforeEach(() => {
  vi.useRealTimers();
  targets = [];
  destroyed = false;
  responses = [];
  mocks.lookup
    .mockReset()
    .mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  mocks.request.mockReset().mockImplementation(
    (
      url: URL,
      options: {
        agent: boolean;
        signal: AbortSignal;
        lookup: (
          hostname: string,
          options: { all: boolean },
          callback: (error: Error | null, records: unknown) => void,
        ) => void;
      },
      callback: (res: IncomingMessage) => void,
    ) => {
      targets.push(url.href);
      // The connection must use the validated address, never resolve again.
      expect(options.agent).toBe(false);
      options.lookup(url.hostname, { all: true }, (err, records) => {
        expect(err).toBeNull();
        expect(records).toEqual([{ address: '93.184.216.34', family: 4 }]);
      });
      const req = new EventEmitter() as EventEmitter & {
        end: () => void;
        destroy: (e?: Error) => void;
      };
      req.destroy = (e) => {
        destroyed = true;
        if (e) req.emit('error', e);
      };
      options.signal.addEventListener('abort', () =>
        req.destroy(new Error('aborted')),
      );
      req.end = () =>
        queueMicrotask(() => {
          const item = responses.shift() ?? {};
          const res = new PassThrough() as PassThrough & {
            statusCode: number;
            headers: Record<string, string>;
          };
          res.statusCode = item.status ?? 200;
          res.headers = item.headers ?? {};
          callback(res as unknown as IncomingMessage);
          for (const chunk of item.chunks ?? [Buffer.from('{}')]) {
            if (!res.destroyed) res.write(chunk);
          }
          if (!item.stall) res.end();
        });
      return req;
    },
  );
});
const fetcher = () =>
  new MetadataFetcher(
    new ConfigService({ IPFS_GATEWAY_URL: 'https://gateway.example/ipfs' }),
  );
describe('metadata URL policy', () => {
  it.each([
    'http://example.org',
    'file:///etc/passwd',
    'https://localhost/m',
    'https://127.1/m',
    'https://169.254.169.254/m',
    'https://10.1.2.3/m',
    'https://[::1]/m',
    'https://[::ffff:127.0.0.1]/m',
    'https://user:pass@example.org/m',
    'ipfs://invalid/file',
    'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3b42cbx7ae7xxt7fdq4z4fdbu/../secret',
    'https://example.org/' + 'a'.repeat(128),
  ])('refuses %s without contacting it', async (url) => {
    await expect(fetcher().fetch(url)).rejects.toBeInstanceOf(
      MetadataFetchError,
    );
    expect(targets).toEqual([]);
  });
  it.each([
    '0.0.0.0',
    '100.64.1.1',
    '172.16.0.1',
    '192.168.1.1',
    '224.0.0.1',
    '::',
    'fc00::1',
    'fe80::1',
    '2001:db8::1',
    '2002:7f00:1::',
    '::ffff:10.0.0.1',
  ])('rejects non-public address %s', (ip) =>
    expect(isPublicAddress(ip)).toBe(false),
  );
  it('rejects mixed public/private DNS answers', async () => {
    mocks.lookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.1', family: 4 },
    ]);
    await expect(
      fetcher().fetch('https://example.org/m'),
    ).rejects.toBeInstanceOf(MetadataFetchError);
    expect(targets).toEqual([]);
  });
  it('rechecks redirects and never requests the private destination', async () => {
    responses.push({
      status: 302,
      headers: { location: 'https://10.0.0.1/secret' },
    });
    await expect(
      fetcher().fetch('https://example.org/m'),
    ).rejects.toBeInstanceOf(MetadataFetchError);
    expect(targets).toEqual(['https://example.org/m']);
  });
  it('returns the raw bytes with safe DNS pinning', async () => {
    const raw = Buffer.from('{ "é": 1 }\n');
    responses.push({ chunks: [raw] });
    expect(await fetcher().fetch('https://example.org/m')).toEqual(raw);
  });
  it('uses only the configured HTTPS gateway for ipfs URLs', async () => {
    await fetcher().fetch(
      'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3b42cbx7ae7xxt7fdq4z4fdbu/m',
    );
    expect(targets).toEqual([
      'https://gateway.example/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3b42cbx7ae7xxt7fdq4z4fdbu/m',
    ]);
  });
  it.each(['https://gateway.example', 'https://gateway.example/'])(
    'reads ipfs URLs under /ipfs of a gateway root (%s)',
    async (gateway) => {
      await new MetadataFetcher(
        new ConfigService({ IPFS_GATEWAY_URL: gateway }),
      ).fetch(
        'ipfs://bafkreifnwj6zpu3ixa4siz2lndqybyc5wnnt3jkwyutci4e2tmbnj3xrdm',
      );
      expect(targets).toEqual([
        'https://gateway.example/ipfs/bafkreifnwj6zpu3ixa4siz2lndqybyc5wnnt3jkwyutci4e2tmbnj3xrdm',
      ]);
    },
  );
  it.each([404, 500])('reports HTTP %s as unreachable', async (status) => {
    responses.push({ status });
    await expect(
      fetcher().fetch('https://example.org/m'),
    ).rejects.toMatchObject({ status: 'URL_NOT_FOUND' });
  });
  it('cuts off a chunked oversized response', async () => {
    responses.push({
      chunks: [Buffer.alloc(METADATA_MAX_BYTES), Buffer.from('x')],
    });
    await expect(
      fetcher().fetch('https://example.org/m'),
    ).rejects.toMatchObject({ status: 'FILE_TOO_LARGE' });
    expect(destroyed).toBe(true);
  });
  it('times out even while DNS stalls', async () => {
    vi.useFakeTimers();
    mocks.lookup.mockReturnValue(new Promise(() => {}));
    const result = expect(
      fetcher().fetch('https://example.org/m'),
    ).rejects.toMatchObject({ status: 'URL_NOT_FOUND' });
    await vi.advanceTimersByTimeAsync(10001);
    await result;
    expect(targets).toEqual([]);
    vi.useRealTimers();
  });
});

it('checks DNS again for each redirect hop', async () => {
  mocks.lookup
    .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }])
    .mockResolvedValueOnce([{ address: '192.168.1.1', family: 4 }]);
  responses.push({
    status: 307,
    headers: { location: 'https://rebound.example/m' },
  });
  await expect(fetcher().fetch('https://example.org/m')).rejects.toMatchObject({
    status: 'URL_NOT_ALLOWED',
  });
  expect(targets).toEqual(['https://example.org/m']);
});
it('bounds redirect loops', async () => {
  responses = Array.from({ length: 4 }, () => ({
    status: 302,
    headers: { location: '/m' },
  }));
  await expect(fetcher().fetch('https://example.org/m')).rejects.toMatchObject({
    status: 'URL_NOT_FOUND',
  });
  expect(targets).toHaveLength(4);
});
it('rejects a large declared length before reading the body', async () => {
  responses.push({
    headers: { 'content-length': String(METADATA_MAX_BYTES + 1) },
  });
  await expect(fetcher().fetch('https://example.org/m')).rejects.toMatchObject({
    status: 'FILE_TOO_LARGE',
  });
  expect(destroyed).toBe(true);
});
it('rejects compressed responses rather than decompressing an unbounded payload', async () => {
  responses.push({ headers: { 'content-encoding': 'gzip' } });
  await expect(fetcher().fetch('https://example.org/m')).rejects.toMatchObject({
    status: 'INCORRECT_FORMAT',
  });
});
it('aborts a response that never finishes', async () => {
  vi.useFakeTimers();
  responses.push({ stall: true });
  const result = expect(
    fetcher().fetch('https://example.org/m'),
  ).rejects.toBeInstanceOf(Error);
  await vi.advanceTimersByTimeAsync(10001);
  await result;
  expect(destroyed).toBe(true);
  vi.useRealTimers();
});
it('accepts globally routable IPv4 and IPv6 only', () => {
  expect(isPublicAddress('8.8.8.8')).toBe(true);
  expect(isPublicAddress('2001:4860:4860::8888')).toBe(true);
  for (let i = 0; i < 256; i++)
    expect(isPublicAddress(`10.${i}.0.1`)).toBe(false);
});
it('rejects IPFS if no HTTPS gateway is configured', async () => {
  await expect(
    new MetadataFetcher(new ConfigService()).fetch(
      'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3b42cbx7ae7xxt7fdq4z4fdbu',
    ),
  ).rejects.toMatchObject({ status: 'URL_NOT_ALLOWED' });
  expect(targets).toEqual([]);
});
