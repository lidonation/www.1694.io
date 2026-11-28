import { BadRequestException } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import type { MetadataFetcher } from './metadata-fetcher';

export async function fetchVoteRationale(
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
    throw new BadRequestException('Vote rationale unavailable');
  }
}
