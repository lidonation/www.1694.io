import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { request } from 'node:https';
import { MetadataValidationStatus as Status } from 'src/common/types';

import {
  METADATA_MAX_BYTES,
  METADATA_URL_MAX_BYTES,
  METADATA_FETCH_TIMEOUT_MS,
  METADATA_MAX_REDIRECTS,
} from 'src/common/metadata-limits';
import { ipfsGatewayRoot } from 'src/common/ipfs-gateway';
const blocked = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(address, prefix, 'ipv4');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
blocked.addSubnet('2001::', 23, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('3fff::', 20, 'ipv6');
export const isPublicAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  return (
    family === 6 &&
    globalV6.check(address, 'ipv6') &&
    !blocked.check(address, 'ipv6')
  );
};
export class MetadataFetchError extends Error {
  constructor(readonly status: Status) {
    super(status);
  }
}
export type FetchLimits = {
  maxBytes: number;
  maxUrlBytes: number;
  accept: string;
};
const metadataLimits: FetchLimits = {
  maxBytes: METADATA_MAX_BYTES,
  maxUrlBytes: METADATA_URL_MAX_BYTES,
  accept: 'application/ld+json, application/json',
};
const denied = () => new MetadataFetchError(Status.URL_NOT_ALLOWED);

@Injectable()
export class MetadataFetcher {
  constructor(private readonly config: ConfigService) {}

  async fetch(
    input: string,
    timeoutMs = METADATA_FETCH_TIMEOUT_MS,
    limits = metadataLimits,
  ): Promise<Buffer> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => {
          controller.abort();
          reject(new MetadataFetchError(Status.URL_NOT_FOUND));
        },
        Math.min(timeoutMs, METADATA_FETCH_TIMEOUT_MS),
      );
    });
    try {
      return await Promise.race([
        this.follow(input, controller.signal, limits),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async follow(
    input: string,
    signal: AbortSignal,
    limits: FetchLimits,
  ): Promise<Buffer> {
    if (Buffer.byteLength(input, 'utf8') > limits.maxUrlBytes) throw denied();
    let url: URL;
    try {
      url = new URL(input);
      if (url.protocol === 'ipfs:') {
        if (/\/(?:\.|%2e){1,2}(?:\/|$)/i.test(input)) throw denied();
        const gateway = new URL(
          this.config.get<string>('IPFS_GATEWAY_URL') || '',
        );
        if (
          gateway.protocol !== 'https:' ||
          url.username ||
          url.password ||
          url.port ||
          !/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})$/.test(url.hostname) ||
          gateway.search ||
          gateway.hash ||
          gateway.username ||
          gateway.password ||
          url.hash ||
          url.pathname.split('/').some((part) => {
            const decoded = decodeURIComponent(part);
            return (
              decoded === '.' ||
              decoded === '..' ||
              decoded.includes('\\') ||
              decoded.includes('/')
            );
          })
        )
          throw denied();
        // Concatenation (not URL resolution) keeps all paths under this gateway.
        url = new URL(
          `${ipfsGatewayRoot(gateway)}/${url.hostname}${url.pathname}${url.search}`,
        );
      }
    } catch {
      throw denied();
    }
    for (let redirects = 0; redirects <= METADATA_MAX_REDIRECTS; redirects++) {
      if (signal.aborted) throw new MetadataFetchError(Status.URL_NOT_FOUND);
      if (url.protocol !== 'https:' || url.username || url.password || url.hash)
        throw denied();
      const host = url.hostname.replace(/^\[|\]$/g, '');
      if (
        host.toLowerCase() === 'localhost' ||
        host.toLowerCase().endsWith('.localhost')
      )
        throw denied();
      const family = isIP(host);
      const addresses = family
        ? [{ address: host, family }]
        : await lookup(host, { all: true, verbatim: true });
      if (
        !addresses.length ||
        addresses.some(({ address }) => !isPublicAddress(address))
      )
        throw denied();
      if (signal.aborted) throw new MetadataFetchError(Status.URL_NOT_FOUND);
      const address = addresses[0];
      const result = await new Promise<Buffer | URL>((resolve, reject) => {
        const req = request(
          url,
          {
            agent: false,
            signal,
            headers: {
              Accept: limits.accept,
              'Accept-Encoding': 'identity',
            },
            // Pin the validated DNS result; TLS still verifies the original hostname.
            lookup: (_hostname, options, callback) => {
              if (options.all) callback(null, [address]);
              else callback(null, address.address, address.family);
            },
          },
          (res) => {
            res.on('error', reject);
            const fail = (error: Error) => {
              reject(error);
              res.destroy();
              req.destroy();
            };
            const code = res.statusCode ?? 0;
            if ([301, 302, 303, 307, 308].includes(code)) {
              res.destroy();
              try {
                if (
                  !res.headers.location ||
                  redirects === METADATA_MAX_REDIRECTS
                )
                  throw new MetadataFetchError(Status.URL_NOT_FOUND);
                resolve(new URL(res.headers.location, url));
              } catch (error) {
                reject(
                  error instanceof Error ? error : new Error(String(error)),
                );
              }
              return;
            }
            if (code < 200 || code >= 300) {
              fail(new MetadataFetchError(Status.URL_NOT_FOUND));
              return;
            }
            if (
              res.headers['content-encoding'] &&
              res.headers['content-encoding'] !== 'identity'
            ) {
              fail(new MetadataFetchError(Status.INCORRECT_FORMAT));
              return;
            }
            if (Number(res.headers['content-length']) > limits.maxBytes) {
              fail(new MetadataFetchError(Status.FILE_TOO_LARGE));
              return;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            res.on('data', (chunk: Buffer) => {
              size += chunk.length;
              if (size > limits.maxBytes) {
                fail(new MetadataFetchError(Status.FILE_TOO_LARGE));
                return;
              }
              chunks.push(chunk);
            });
            res.on('aborted', () =>
              reject(new MetadataFetchError(Status.URL_NOT_FOUND)),
            );
            res.on('end', () => resolve(Buffer.concat(chunks, size)));
          },
        );
        req.on('error', reject);
        req.end();
      });
      if (Buffer.isBuffer(result)) return result;
      url = result;
    }
    throw new MetadataFetchError(Status.URL_NOT_FOUND);
  }
}
