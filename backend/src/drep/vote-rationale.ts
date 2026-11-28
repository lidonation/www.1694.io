import { BadGatewayException } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import type { MetadataFetcher } from './metadata-fetcher';

// Content is verified against its on-chain hash, so a cached result never goes stale.
const MAX_CACHED = 200;
const cache = new Map<string, Promise<unknown>>();

async function load(
  fetcher: MetadataFetcher,
  url: string,
  hash: string,
): Promise<unknown> {
  try {
    const bytes = await fetcher.fetch(url);
    if (blake2bHex(bytes, undefined, 32) !== hash.toLowerCase())
      throw new Error('Anchor hash mismatch');
    return JSON.parse(bytes.toString('utf8')) as unknown;
  } catch {
    throw new BadGatewayException('Vote rationale unavailable');
  }
}

export function fetchVoteRationale(
  fetcher: MetadataFetcher,
  url: string,
  hash: string,
): Promise<unknown> {
  const key = `${hash.toLowerCase()} ${url}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  if (cache.size >= MAX_CACHED) {
    const [oldest] = cache.keys();
    cache.delete(oldest);
  }
  const pending = load(fetcher, url, hash);
  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}
